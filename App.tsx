import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { useFonts } from 'expo-font';
import { Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { colors } from './src/theme';
import { DEFAULT_SETTINGS, type Recipe, type Settings, type Step } from './src/types';
import { AppError, toAppError } from './src/lib/errors';
import { processVideo, type Stage } from './src/lib/pipeline';
import { clearRecipes, clearStatus, deleteRecipe, findCached, loadRecipes, loadSettings, loadStatus, saveRecipe, saveSettings, saveStatus } from './src/lib/storage';
import { extractUrl, parseVideoId } from './src/lib/youtube';
import { ALL_FEATURES, DEFAULT_STATUS, atRecipeLimit, featuresFor, type AccountStatus } from './src/lib/plan';
import { setAccessTokenProvider } from './src/lib/ai';
import { supabase } from './src/lib/supabase';
import { deleteAccount, exchangeFromUrl, signOut } from './src/lib/auth';
import { deleteAllCloudRecipes, deleteCloudRecipe, fetchStatus, pushRecipes, syncAll } from './src/lib/cloud';
import { SAMPLE } from './src/sample';
import { HomeScreen } from './src/screens/Home';
import { ProcessingScreen, type StageMap } from './src/screens/Processing';
import { ErrorScreen } from './src/screens/ErrorScreen';
import { ChecklistScreen } from './src/screens/Checklist';
import { CookScreen } from './src/screens/Cook';
import { SettingsScreen } from './src/screens/Settings';
import { AuthScreen, NewPasswordScreen } from './src/screens/Auth';
import { PaywallScreen } from './src/screens/Paywall';

type Route =
  | { name: 'home' }
  | { name: 'processing'; input: string; videoId?: string }
  | { name: 'error'; error: AppError; input?: string }
  | { name: 'checklist'; recipe: Recipe }
  | { name: 'cook'; recipe: Recipe; steps: Step[] }
  | { name: 'settings'; from: Route }
  | { name: 'paywall'; from: Route };

const BLANK: StageMap = { video: 'pending', description: 'pending', comment: 'pending', captions: 'pending', ai: 'pending', write: 'pending' };

export default function App() {
  return (
    <SafeAreaProvider>
      <ShareIntentProvider options={{ disabled: Platform.OS === 'web' }}>
        <Root />
      </ShareIntentProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const [fontsLoaded] = useFonts({ Fraunces_600SemiBold, Fraunces_700Bold, DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [stages, setStages] = useState<StageMap>(BLANK);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [status, setStatus] = useState<AccountStatus>(DEFAULT_STATUS);
  const abort = useRef<AbortController | null>(null);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  // Latest values for callbacks that outlive a render.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const statusRef = useRef(status);
  statusRef.current = status;
  const recipesRef = useRef(recipes);
  recipesRef.current = recipes;

  const features = session ? featuresFor(status.plan, !!settings.geminiKey) : ALL_FEATURES;

  // ---- boot: settings, recipes, last known plan, saved sign-in
  useEffect(() => {
    setAccessTokenProvider(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);
    (async () => {
      const [s, r, st] = await Promise.all([loadSettings(), loadRecipes(), loadStatus()]);
      setSettings(s);
      setRecipes(r);
      setStatus(st);
      setLoaded(true);
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      setAuthReady(true);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setStatus(DEFAULT_STATUS);
        void clearStatus();
        setRoute({ name: 'home' });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- links that bring people back from Google / email confirmation / password reset
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const handle = (url: string | null) => {
      if (url && url.includes('auth-callback')) void exchangeFromUrl(url);
    };
    void Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, []);

  const refreshRecipes = useCallback(async () => setRecipes(await loadRecipes()), []);

  const refreshStatus = useCallback(async () => {
    if (!sessionRef.current) return;
    const s = await fetchStatus();
    if (s) {
      setStatus(s);
      void saveStatus(s);
    }
  }, []);

  // ---- when someone signs in (or becomes Plus): learn their plan, and sync the cloud
  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void refreshStatus();
  }, [userId, refreshStatus]);
  useEffect(() => {
    if (userId && status.plan === 'paid') void syncAll(userId).then((changed) => { if (changed) void refreshRecipes(); });
  }, [userId, status.plan, refreshRecipes]);

  // Coming back to the app (for example after paying in a UPI app, or after the owner confirmed a payment): re-check the plan.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshStatus();
    });
    return () => sub.remove();
  }, [refreshStatus]);

  const openPaywall = () => setRoute((r) => (r.name === 'paywall' ? r : { name: 'paywall', from: r }));

  const run = useCallback(async (input: string) => {
    const videoId = parseVideoId(input) ?? undefined;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setStages(BLANK);
    // Saved already? Open it instantly, works offline too.
    const cached = videoId ? await findCached(videoId) : null;
    if (cached) return setRoute({ name: 'checklist', recipe: cached });
    // Free shelf full? Say so before spending any AI.
    const plan = statusRef.current.plan;
    if (sessionRef.current && atRecipeLimit(featuresFor(plan, !!settingsRef.current.geminiKey), recipesRef.current)) {
      return setRoute({ name: 'error', error: new AppError('RECIPE_LIMIT'), input });
    }
    setRoute({ name: 'processing', input, videoId });
    try {
      const { recipe } = await processVideo(
        input,
        settingsRef.current,
        (stage: Stage, st) => setStages((p) => ({ ...p, [stage]: st })),
        { signal: ac.signal, access: { signedIn: !!sessionRef.current, plan } },
      );
      if (ac.signal.aborted) return;
      await saveRecipe(recipe);
      if (plan === 'paid' && sessionRef.current) void pushRecipes(sessionRef.current.user.id, [recipe]).catch(() => {});
      void refreshRecipes();
      void refreshStatus();
      setRoute({ name: 'checklist', recipe });
    } catch (e) {
      if (ac.signal.aborted) return;
      void refreshStatus();
      setRoute({ name: 'error', error: toAppError(e), input });
    }
  }, [refreshRecipes, refreshStatus]);

  // Something was shared to the app from YouTube (kept until the person is signed in).
  useEffect(() => {
    if (!hasShareIntent || !loaded || !session) return;
    const text = shareIntent?.webUrl ?? shareIntent?.text ?? '';
    resetShareIntent();
    const url = extractUrl(text) ?? text;
    if (url) void run(url);
  }, [hasShareIntent, loaded, session, shareIntent, resetShareIntent, run]);

  const cancel = () => {
    abort.current?.abort();
    setRoute({ name: 'home' });
  };

  // Android hardware back button.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      switch (route.name) {
        case 'home':
          return false;
        case 'processing':
          cancel();
          return true;
        case 'cook':
          Alert.alert('Leave cooking?', 'Timers will stop.', [
            { text: 'Keep cooking', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => setRoute({ name: 'home' }) },
          ]);
          return true;
        case 'settings':
        case 'paywall':
          setRoute(route.from.name === 'error' || route.from.name === 'processing' ? { name: 'home' } : route.from);
          return true;
        default:
          setRoute({ name: 'home' });
          return true;
      }
    });
    return () => sub.remove();
  }, [route]);

  const clearAll = async () => {
    const paid = statusRef.current.plan === 'paid' && sessionRef.current;
    const go = async () => {
      await clearRecipes();
      if (paid) await deleteAllCloudRecipes(sessionRef.current!.user.id).catch(() => {});
      void refreshRecipes();
    };
    if (!paid) return go();
    Alert.alert('Delete all recipes?', 'This also deletes your cloud copies, on every phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete all', style: 'destructive', onPress: () => void go() },
    ]);
  };

  if (!fontsLoaded || !loaded || !authReady) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.tomato} />
      </View>
    );
  }

  // ---- sign-in gate
  if (recovery) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar style="dark" />
        <NewPasswordScreen onDone={() => setRecovery(false)} />
      </View>
    );
  }
  if (!session) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar style="dark" />
        <AuthScreen />
      </View>
    );
  }

  let screen: React.ReactNode;
  switch (route.name) {
    case 'home':
      screen = (
        <HomeScreen
          recipes={recipes}
          status={status}
          onUpgrade={openPaywall}
          onSubmit={(t) => void run(t)}
          onOpenRecipe={(r) => setRoute({ name: 'checklist', recipe: r })}
          onDeleteRecipe={async (id) => {
            await deleteRecipe(id);
            if (statusRef.current.plan === 'paid') void deleteCloudRecipe(id).catch(() => {});
            void refreshRecipes();
          }}
          onSettings={() => setRoute({ name: 'settings', from: route })}
          onSample={() => setRoute({ name: 'checklist', recipe: SAMPLE })}
        />
      );
      break;
    case 'processing':
      screen = <ProcessingScreen stages={stages} videoId={route.videoId} onCancel={cancel} />;
      break;
    case 'error':
      screen = (
        <ErrorScreen
          error={route.error}
          onTryAnother={() => setRoute({ name: 'home' })}
          onRetry={() => (route.input ? void run(route.input) : setRoute({ name: 'home' }))}
          onSettings={() => setRoute({ name: 'settings', from: route })}
          onUpgrade={openPaywall}
        />
      );
      break;
    case 'checklist':
      screen = <ChecklistScreen key={route.recipe.id} recipe={route.recipe} settings={settings} canAdapt={features.adapt} onUpgrade={openPaywall} onStart={(steps) => setRoute({ name: 'cook', recipe: route.recipe, steps })} onBack={() => setRoute({ name: 'home' })} />;
      break;
    case 'cook':
      screen = <CookScreen key={route.recipe.id} recipe={route.recipe} steps={route.steps} settings={settings} onExit={() => setRoute({ name: 'home' })} />;
      break;
    case 'settings':
      screen = (
        <SettingsScreen
          settings={settings}
          onSave={async (s) => { await saveSettings(s); setSettings(s); }}
          onBack={() => setRoute(route.from.name === 'error' || route.from.name === 'processing' ? { name: 'home' } : route.from)}
          onClearRecipes={clearAll}
          account={{ label: session.user.email || session.user.phone || 'Signed in' }}
          status={status}
          onUpgrade={openPaywall}
          onSignOut={() => void signOut()}
          onDeleteAccount={async () => {
            const r = await deleteAccount();
            if (!r.ok) Alert.alert('Could not delete the account', 'Check your internet connection and try again.');
          }}
        />
      );
      break;
    case 'paywall':
      screen = (
        <PaywallScreen
          status={status}
          onClose={() => setRoute(route.from.name === 'error' || route.from.name === 'processing' ? { name: 'home' } : route.from)}
          onRefresh={refreshStatus}
        />
      );
      break;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={route.name === 'cook' ? 'light' : 'dark'} />
      {screen}
    </View>
  );
}
