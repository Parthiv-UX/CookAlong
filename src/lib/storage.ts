import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { DEFAULT_SETTINGS, type Recipe, type Settings } from '../types';
import { DEFAULT_STATUS, parseStatus, type AccountStatus } from './plan';

const SETTINGS_KEY = 'cookalong:settings:v1';
const RECIPES_KEY = 'cookalong:recipes:v1';
const SECRET_GEMINI = 'cookalong_gemini_key';
const SECRET_YT = 'cookalong_youtube_key';

async function getSecret(key: string): Promise<string> {
  if (Platform.OS === 'web') return (await AsyncStorage.getItem(key)) ?? '';
  return (await SecureStore.getItemAsync(key)) ?? '';
}
async function setSecret(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') return void (await AsyncStorage.setItem(key, value));
  if (!value) return void (await SecureStore.deleteItemAsync(key));
  await SecureStore.setItemAsync(key, value);
}

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  const base = { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) } as Settings;
  base.geminiKey = await getSecret(SECRET_GEMINI);
  base.youtubeKey = await getSecret(SECRET_YT);
  return base;
}

export async function saveSettings(s: Settings): Promise<void> {
  const { geminiKey, youtubeKey, ...plain } = s;
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(plain));
  await setSecret(SECRET_GEMINI, geminiKey.trim());
  await setSecret(SECRET_YT, youtubeKey.trim());
}

export async function loadRecipes(): Promise<Recipe[]> {
  const raw = await AsyncStorage.getItem(RECIPES_KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as Recipe[];
    return list.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveRecipe(r: Recipe): Promise<void> {
  const list = (await loadRecipes()).filter((x) => x.id !== r.id && !(x.videoId === r.videoId && x.source !== 'sample'));
  list.unshift(r);
  await AsyncStorage.setItem(RECIPES_KEY, JSON.stringify(list.slice(0, 100)));
}

export async function deleteRecipe(id: string): Promise<void> {
  const list = (await loadRecipes()).filter((x) => x.id !== id);
  await AsyncStorage.setItem(RECIPES_KEY, JSON.stringify(list));
}

export async function clearRecipes(): Promise<void> {
  await AsyncStorage.removeItem(RECIPES_KEY);
}

export async function findCached(videoId: string): Promise<Recipe | null> {
  return (await loadRecipes()).find((r) => r.videoId === videoId && r.source !== 'sample') ?? null;
}

const STATUS_KEY = 'cookalong:status:v1';
/** The last plan we heard about, so the app still knows your plan when offline. */
export async function loadStatus(): Promise<AccountStatus> {
  try {
    const raw = await AsyncStorage.getItem(STATUS_KEY);
    return raw ? parseStatus(JSON.parse(raw)) : DEFAULT_STATUS;
  } catch {
    return DEFAULT_STATUS;
  }
}
export async function saveStatus(s: AccountStatus): Promise<void> {
  await AsyncStorage.setItem(STATUS_KEY, JSON.stringify(s));
}
export async function clearStatus(): Promise<void> {
  await AsyncStorage.removeItem(STATUS_KEY);
}
