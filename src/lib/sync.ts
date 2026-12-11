import type { Recipe } from '../types';

/**
 * Work out what to copy between this phone and the cloud. Pure, so it is easy to test.
 * - Cloud recipes this phone does not have are saved here.
 * - Local recipes the cloud does not have are pushed up.
 * The same video is never kept twice (the phone stores one recipe per video), so two devices that
 * each made a recipe for the same video do not overwrite each other forever.
 */
export function planSync(local: Recipe[], cloud: Recipe[]): { toSave: Recipe[]; toPush: Recipe[] } {
  const real = local.filter((r) => r.source !== 'sample');
  const localIds = new Set(real.map((r) => r.id));
  const localVideos = new Set(real.map((r) => r.videoId));
  const cloudIds = new Set(cloud.map((r) => r.id));
  const cloudVideos = new Set(cloud.map((r) => r.videoId));
  return {
    toSave: cloud.filter((r) => !localIds.has(r.id) && !localVideos.has(r.videoId)),
    toPush: real.filter((r) => !cloudIds.has(r.id) && !cloudVideos.has(r.videoId)),
  };
}

/** A recipe is only trusted from the cloud if it has the shape the app needs. */
export function isRecipe(x: unknown): x is Recipe {
  const r = x as Recipe;
  return !!r && typeof r.id === 'string' && typeof r.videoId === 'string' && typeof r.title === 'string' && Array.isArray(r.ingredients) && Array.isArray(r.steps);
}
