import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Linking as RNLinking, Platform, Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import type { Session } from '@supabase/supabase-js';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { color } from './src/theme';
import { DEFAULT_SETTINGS, type Recipe, type Settings } from './src/types';
import { AppError, toAppError } from './src/lib/errors';
import { processVideo, type Stage } from './src/lib/pipeline';
import { clearRecipes, clearStatus, deleteRecipe, findCached, loadRecipes, loadSettings, loadStatus, saveRecipe, saveSettings, saveStatus } from './src/lib/storage';
import { extractUrl, fetchOEmbed, parseVideoId } from './src/lib/youtube';
import { DEFAULT_STATUS, atRecipeLimit, featuresFor, type AccountStatus } from './src/lib/plan';
import { setAccessTokenProvider } from './src/lib/ai';
import { supabase } from './src/lib/supabase';
import { deleteAccount, exchangeFromUrl, signOut } from './src/lib/auth';
import { deleteAllCloudRecipes, deleteCloudRecipe, fetchStatus, pushRecipes, syncAll } from './src/lib/cloud';
import { SAMPLE } from './src/sample';
import { HomeScreen } from './src/screens/Home';
import { ActivationSheet, type SheetPhase, type StageMap } from './src/screens/Activation';
import { CookScreen } from './src/screens/Cook';
import { SettingsScreen } from './src/screens/Settings';
import { AuthScreen, NewPasswordScreen } from './src/screens/Auth';
import { PaywallScreen } from './src/screens/Paywall';
import { Icon } from './src/components/icons';
import { T } from './src/components/ds';

/**
 * Screens (no router; a tiny state machine as before):
 *   home     — only when the app is opened from the launcher
 *   sheet    — 02 Activation → 03a Preparing → 03b Ready (or an error), over the source app
 *   cook     — Cooking Mode, ending in 16 Completion
 *   settings / account / paywall — reachable only from Settings; never part of the cooking flow
 */
type Route =
  | { name: 'home' }
  | { name: 'sheet'; phase: SheetPhase; input: string; videoId?: string; title?: string; channel?: string; recipe?: Recipe; error?: AppError; fromShare: boolean }
  | { name: 'cook'; recipe: Recipe; fromShare: boolean; overview?: boolean }
  | { name: 'settings' }
  | { name: 'account' }
  | { name: 'paywall' };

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
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [stages, setStages] = useState<StageMap>(BLANK);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [focusRecipes, setFocusRecipes] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [status, setStatus] = useState<AccountStatus>(DEFAULT_STATUS);
  const abort = useRef<AbortController | null>(null);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const statusRef = useRef(status);
  statusRef.current = status;
  const recipesRef = useRef(recipes);
  recipesRef.current = recipes;
  // One-time sign-in: only a real account counts. (A leftover guest session from an early test build is treated as signed out.)
  const signedIn = !!session && !session.user.is_anonymous;
  const anonymous = !signedIn;
  const anonymousRef = useRef(anonymous);
  anonymousRef.current = anonymous;

  // ---- boot. Sign in once (Google or email); Supabase keeps the session on the phone, so the next launch
  // goes straight to Home. Signing in is what ties Plus, the daily limit and cloud recipes to a person
  // instead of to an install that can be wiped.
  useEffect(() => {
    setAccessTokenProvider(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);
    (async () => {
      const [s, r, st] = await Promise.all([loadSettings(), loadRecipes(), loadStatus()]);
      setSettings(s);
      setRecipes(r);
      setStatus(st);
      setLoaded(true);
      const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      setSession(data.session ?? null);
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

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void refreshStatus();
  }, [userId, refreshStatus]);
  useEffect(() => {
    if (userId && !anonymous && status.plan === 'paid') void syncAll(userId).then((changed) => { if (changed) void refreshRecipes(); });
  }, [userId, anonymous, status.plan, refreshRecipes]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshStatus();
    });
    return () => sub.remove();
  }, [refreshStatus]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    void saveSettings(next);
  }, []);

  /** Leave Cooking Assist. From a share, that means handing the cook back to the source app. */
  const leave = useCallback((fromShare: boolean) => {
    abort.current?.abort();
    if (fromShare && Platform.OS === 'android') {
      setRoute({ name: 'home' });
      BackHandler.exitApp();
    } else setRoute({ name: 'home' });
  }, []);

  // ---- the recipe pipeline, shown in the sheet
  const prepare = useCallback(
    async (input: string, fromShare: boolean, meta: { videoId?: string; title?: string; channel?: string }) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      setStages(BLANK);
      const base = { name: 'sheet' as const, input, fromShare, ...meta };
      const cached = meta.videoId ? await findCached(meta.videoId) : null;
      if (cached) return setRoute({ ...base, phase: 'ready', recipe: cached });
      const plan = statusRef.current.plan;
      // Shelf full (free 5, Plus 100)? Say so before spending any AI. A recipe already on the phone opened above.
      if (atRecipeLimit(featuresFor(plan, !!settingsRef.current.geminiKey), recipesRef.current)) {
        return setRoute({ ...base, phase: 'error', error: new AppError(plan === 'paid' ? 'PLUS_RECIPE_LIMIT' : 'RECIPE_LIMIT') });
      }
      setRoute({ ...base, phase: 'preparing' });
      try {
        const { recipe } = await processVideo(input, settingsRef.current, (stage: Stage, st) => setStages((p) => ({ ...p, [stage]: st })), {
          signal: ac.signal,
          access: { signedIn: !!sessionRef.current, plan },
        });
        if (ac.signal.aborted) return;
        await saveRecipe(recipe);
        if (plan === 'paid' && sessionRef.current && !anonymousRef.current) void pushRecipes(sessionRef.current.user.id, [recipe]).catch(() => {});
        void refreshRecipes();
        void refreshStatus();
        setRoute((r) => (r.name === 'sheet' && r.input === input ? { ...base, phase: 'ready', recipe } : r));
      } catch (e) {
        if (ac.signal.aborted) return;
        void refreshStatus();
        setRoute((r) => (r.name === 'sheet' && r.input === input ? { ...base, phase: 'error', error: toAppError(e) } : r));
      }
    },
    [refreshRecipes, refreshStatus],
  );
  /** Open the activation sheet for a link. From a share we ask first (02); a pasted link goes straight to preparing. */
  const openLink = useCallback(
    (text: string, fromShare: boolean) => {
      const input = extractUrl(text) ?? text;
      const videoId = parseVideoId(input) ?? undefined;
      if (!videoId) {
        setRoute({ name: 'sheet', phase: 'error', input, fromShare, error: new AppError('INVALID_LINK') });
        return;
      }
      if (fromShare) setRoute({ name: 'sheet', phase: 'confirm', input, videoId, fromShare });
      else void prepare(input, false, { videoId });
      // Fill in the source card (title, channel) from YouTube's public oEmbed.
      void fetchOEmbed(videoId)
        .then((o) => o && setRoute((r) => (r.name === 'sheet' && r.videoId === videoId ? { ...r, title: r.title ?? o.title, channel: r.channel ?? o.author } : r)))
        .catch(() => {});
    },
    [prepare],
  );

  // Something was shared to the app (YouTube → Share → Cooking Assist). If nobody is signed in yet, it waits
  // here and opens the moment they finish signing in.
  useEffect(() => {
    if (!hasShareIntent || !loaded || !signedIn) return;
    const text = shareIntent?.webUrl ?? shareIntent?.text ?? '';
    resetShareIntent();
    if (text) openLink(text, true);
  }, [hasShareIntent, loaded, signedIn, shareIntent, resetShareIntent, openLink]);

  // Android back button.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      switch (route.name) {
        case 'home':
          return false;
        case 'sheet':
          leave(route.fromShare);
          return true;
        case 'cook':
          return true; // Cooking Mode has its own Exit; a stray back press must not lose the cook's place.
        case 'account':
        case 'paywall':
          setRoute({ name: 'settings' });
          return true;
        default:
          setRoute({ name: 'home' });
          return true;
      }
    });
    return () => sub.remove();
  }, [route, leave]);

  const clearAll = async () => {
    await clearRecipes();
    if (statusRef.current.plan === 'paid' && sessionRef.current && !anonymousRef.current) await deleteAllCloudRecipes(sessionRef.current.user.id).catch(() => {});
    void refreshRecipes();
  };

  // Signing in from Settings lands back in Settings.
  useEffect(() => {
    if (route.name === 'account' && session && !anonymous) setRoute({ name: 'settings' });
  }, [route.name, session, anonymous]);

  if (!fontsLoaded || !loaded || !authReady) {
    return (
      <View style={{ flex: 1, backgroundColor: color.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={color.primary} />
      </View>
    );
  }

  if (recovery) {
    return (
      <View style={{ flex: 1, backgroundColor: color.background }}>
        <StatusBar style="dark" />
        <NewPasswordScreen onDone={() => setRecovery(false)} />
      </View>
    );
  }

  if (!signedIn) {
    return (
      <View style={{ flex: 1, backgroundColor: color.background }}>
        <StatusBar style="dark" />
        <AuthScreen />
      </View>
    );
  }

  let screen: React.ReactNode;
  // When opened from a share, the sheet floats over the source app (see plugins/withTranslucentShare.js);
  // otherwise it floats over the Home page.
  const overSource = route.name === 'sheet' && route.fromShare && Platform.OS === 'android' && !!Constants.expoConfig?.extra?.translucentShare;
  const home = (
    <HomeScreen
      recipes={recipes}
      plan={status.plan}
      focusRecipes={focusRecipes}
      onUpgrade={() => setRoute({ name: 'paywall' })}
      onSubmit={(t) => openLink(t, false)}
      onOpenRecipe={(r) => {
        setFocusRecipes(false);
        setRoute({ name: 'cook', recipe: r, fromShare: false });
      }}
      onDeleteRecipe={async (id) => {
        await deleteRecipe(id);
        if (statusRef.current.plan === 'paid' && !anonymousRef.current) void deleteCloudRecipe(id).catch(() => {});
        void refreshRecipes();
      }}
      onSettings={() => setRoute({ name: 'settings' })}
      onSample={() => setRoute({ name: 'sheet', phase: 'ready', input: SAMPLE.url, videoId: SAMPLE.videoId, recipe: SAMPLE, fromShare: false })}
    />
  );

  switch (route.name) {
    case 'home':
      screen = home;
      break;
    case 'sheet':
      screen = (
        <>
          {overSource ? null : home}
          <ActivationSheet
            phase={route.phase}
            videoId={route.videoId}
            title={route.title}
            channel={route.channel}
            stages={stages}
            recipe={route.recipe}
            error={route.error}
            overSource={overSource}
            onStart={() => void prepare(route.input, route.fromShare, { videoId: route.videoId, title: route.title, channel: route.channel })}
            onCancel={() => leave(route.fromShare)}
            onStartCooking={() => route.recipe && setRoute({ name: 'cook', recipe: route.recipe, fromShare: route.fromShare })}
            onReview={() => route.recipe && setRoute({ name: 'cook', recipe: route.recipe, fromShare: route.fromShare, overview: true })}
            onRetry={() => void prepare(route.input, route.fromShare, { videoId: route.videoId, title: route.title, channel: route.channel })}
            onSettings={() => setRoute({ name: 'settings' })}
            onUpgrade={() => setRoute({ name: 'paywall' })}
            onManageRecipes={() => {
              setFocusRecipes(true);
              setRoute({ name: 'home' });
            }}
          />
        </>
      );
      break;
    case 'cook':
      screen = (
        <CookScreen
          key={route.recipe.id}
          recipe={route.recipe}
          settings={settings}
          onSettings={updateSettings}
          startWithOverview={route.overview}
          onExit={() => leave(route.fromShare)}
          onReturnToSource={() => {
            const r = route.recipe;
            setRoute({ name: 'home' });
            // Resume the source: open the video in YouTube (at the end of the last step if we know it).
            const t = r.steps[r.steps.length - 1]?.endSec;
            void RNLinking.openURL(t ? `${r.url}&t=${Math.floor(t)}s` : r.url);
          }}
        />
      );
      break;
    case 'settings':
      screen = (
        <SettingsScreen
          settings={settings}
          onSave={async (s) => {
            await saveSettings(s);
            setSettings(s);
          }}
          onBack={() => setRoute({ name: 'home' })}
          onClearRecipes={clearAll}
          account={{ label: session?.user.email || session?.user.phone || 'Signed in' }}
          anonymous={anonymous}
          onSignIn={() => setRoute({ name: 'account' })}
          status={status}
          onUpgrade={() => setRoute({ name: 'paywall' })}
          onSignOut={() => void signOut()}
          onDeleteAccount={async () => {
            await deleteAccount();
          }}
        />
      );
      break;
    case 'account':
      screen = (
        <View style={{ flex: 1 }}>
          <BackRow label="Settings" onPress={() => setRoute({ name: 'settings' })} />
          <View style={{ flex: 1 }}>
            <AuthScreen />
          </View>
        </View>
      );
      break;
    case 'paywall':
      screen = <PaywallScreen status={status} onClose={() => setRoute({ name: 'settings' })} onRefresh={refreshStatus} />;
      break;
  }

  return (
    <View style={{ flex: 1, backgroundColor: overSource ? 'transparent' : color.background }}>
      <StatusBar style="dark" />
      {screen}
    </View>
  );
}

function BackRow({ label, onPress }: { label: string; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${label}`} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: insets.top + 8, paddingHorizontal: 16, height: insets.top + 56, backgroundColor: color.background }}>
      <Icon name="arrow_back" size={22} />
      <T v="label" style={{ fontSize: 15 }}>{label}</T>
    </Pressable>
  );
}
