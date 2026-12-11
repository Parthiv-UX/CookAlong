import type { Recipe } from '../types';
import { DEFAULT_STATUS, parseStatus, type AccountStatus } from './plan';
import { isRecipe, planSync } from './sync';
import { supabase } from './supabase';
import { loadRecipes, saveRecipe } from './storage';

/** My plan and how many smart recipes I have left. Falls back to the free default if offline. */
export async function fetchStatus(): Promise<AccountStatus | null> {
  const { data, error } = await supabase.rpc('get_my_status');
  if (error || !data) return null;
  return parseStatus(data);
}

export async function fetchCloudRecipes(): Promise<Recipe[]> {
  const { data, error } = await supabase.from('recipes').select('data').order('updated_at', { ascending: false });
  if (error || !data) throw error ?? new Error('no data');
  return data.map((row) => row.data).filter(isRecipe);
}

export async function pushRecipes(userId: string, recipes: Recipe[]): Promise<void> {
  if (!recipes.length) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from('recipes').upsert(
    recipes.map((r) => ({ user_id: userId, id: r.id, data: r, updated_at: now })),
    { onConflict: 'user_id,id' },
  );
  if (error) throw error;
}

export async function deleteCloudRecipe(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAllCloudRecipes(userId: string): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('user_id', userId);
  if (error) throw error;
}

/** Two-way copy between this phone and the cloud. Safe to run any time; it only ever adds. */
export async function syncAll(userId: string): Promise<boolean> {
  try {
    const [local, cloud] = await Promise.all([loadRecipes(), fetchCloudRecipes()]);
    const { toSave, toPush } = planSync(local, cloud);
    for (const r of toSave) await saveRecipe(r);
    await pushRecipes(userId, toPush);
    return toSave.length > 0;
  } catch {
    return false; // offline or not allowed: try again next time
  }
}

export { DEFAULT_STATUS };
