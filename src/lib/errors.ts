export type ErrorCode =
  | 'INVALID_LINK'
  | 'VIDEO_UNAVAILABLE'
  | 'NOT_ENGLISH'
  | 'NO_ENGLISH_TRANSCRIPT'
  | 'NOT_A_RECIPE'
  | 'RECIPE_UNCLEAR'
  | 'AI_KEY_MISSING'
  | 'AI_KEY_INVALID'
  | 'AI_RATE_LIMIT'
  | 'AI_VIDEO_UNREADABLE'
  | 'AI_UNAVAILABLE'
  | 'AI_BAD_REPLY'
  | 'AUTH_REQUIRED'
  | 'PAID_ONLY'
  | 'PAID_VIDEO'
  | 'DAILY_LIMIT'
  | 'VIDEO_LIMIT'
  | 'RECIPE_LIMIT'
  | 'PLUS_RECIPE_LIMIT'
  | 'NETWORK'
  | 'CANCELLED'
  | 'UNKNOWN';

export type ErrorAction = 'try-another' | 'retry' | 'open-settings' | 'open-youtube' | 'upgrade' | 'manage-recipes';

export type ErrorCopy = {
  title: string;
  message: string;
  /** What the user can do next, plain language. */
  tips: string[];
  /** First = primary button. */
  actions: ErrorAction[];
  /** Icon name from Feather. */
  icon: string;
  /** Visual tone for the icon bubble. */
  tone: 'warn' | 'bad' | 'info';
};

export const ERROR_COPY: Record<ErrorCode, ErrorCopy> = {
  INVALID_LINK: {
    title: "That doesn't look like a YouTube link",
    message: 'I could not find a YouTube video address in what you pasted.',
    tips: [
      'Open the video in YouTube, tap Share, then Copy link.',
      'Links that start with youtube.com/watch, youtu.be/ or youtube.com/shorts/ all work.',
    ],
    actions: ['try-another'],
    icon: 'link-2',
    tone: 'warn',
  },
  VIDEO_UNAVAILABLE: {
    title: "This video isn't available",
    message: 'YouTube says the video is private, removed, or blocked in your region.',
    tips: ['Check that the video opens in the YouTube app.', 'Only public videos can be read.'],
    actions: ['try-another', 'open-youtube'],
    icon: 'eye-off',
    tone: 'bad',
  },
  NOT_ENGLISH: {
    title: 'Language problem: this recipe is not in English',
    message:
      'The spoken language or the written recipe is not English. For now Cooking Assist only understands English recipes.',
    tips: [
      'Try another video, or look for an English version from the same creator.',
      'English-language support is the first thing we are building; other languages can come later.',
    ],
    actions: ['try-another', 'open-youtube'],
    icon: 'globe',
    tone: 'warn',
  },
  NO_ENGLISH_TRANSCRIPT: {
    title: 'Language problem: no English speech or captions',
    message:
      'I could not find any English speech or captions in this video, so I cannot read the recipe out of it.',
    tips: [
      'Videos with no talking (music only) need the recipe in the description or a comment.',
      'Try a video where the cook explains the steps in English.',
    ],
    actions: ['try-another', 'open-youtube'],
    icon: 'mic-off',
    tone: 'warn',
  },
  NOT_A_RECIPE: {
    title: "This doesn't look like a recipe video",
    message:
      'I watched the video but could not find a cooking recipe with ingredients and steps in it.',
    tips: [
      'It might be a review, vlog or restaurant tour.',
      'Try a video that shows how to make one dish from start to finish.',
    ],
    actions: ['try-another', 'open-youtube'],
    icon: 'help-circle',
    tone: 'info',
  },
  RECIPE_UNCLEAR: {
    title: 'I could not understand this recipe well enough',
    message:
      'I found some cooking, but not enough clear steps or ingredients to build a reliable recipe.',
    tips: [
      'Videos where the cook names ingredients and amounts work best.',
      'If the description contains the recipe, adding a YouTube key in Settings can help.',
    ],
    actions: ['try-another', 'retry'],
    icon: 'alert-circle',
    tone: 'warn',
  },
  AI_KEY_MISSING: {
    title: 'This recipe is only in the video, so I need the AI',
    message:
      'The recipe is not written in the description, and listening to a video needs a free Gemini key.',
    tips: [
      'Add your free Gemini key in Settings. It takes about a minute and costs nothing.',
      'Your key stays on this phone.',
    ],
    actions: ['open-settings', 'try-another'],
    icon: 'key',
    tone: 'info',
  },
  AI_KEY_INVALID: {
    title: 'Google did not accept the Gemini key',
    message: 'The key may be mistyped, deleted, or not allowed to use this model.',
    tips: [
      'Open Settings and paste the key again.',
      'Use Test key in Settings to check it before trying a video.',
    ],
    actions: ['open-settings', 'retry'],
    icon: 'key',
    tone: 'bad',
  },
  AI_RATE_LIMIT: {
    title: 'The free Gemini limit has been reached',
    message:
      'Google limits how much the free plan can watch each minute and each day. This is a limit on the AI service, not a problem with your video.',
    tips: [
      'Wait a minute and try again; if it keeps happening, try again tomorrow.',
      'Shorter videos use less of the free allowance.',
    ],
    actions: ['retry', 'try-another'],
    icon: 'clock',
    tone: 'warn',
  },
  AI_VIDEO_UNREADABLE: {
    title: 'The AI could not open this video',
    message:
      'Gemini can only read public YouTube videos. This one may be private, unlisted, age-restricted, live, or too long.',
    tips: ['Try a public video that is a normal upload, under an hour long.'],
    actions: ['try-another', 'open-youtube'],
    icon: 'film',
    tone: 'warn',
  },
  AI_UNAVAILABLE: {
    title: 'The AI service is having trouble',
    message: 'Google returned a server error. This is usually temporary.',
    tips: ['Try again in a minute.'],
    actions: ['retry', 'try-another'],
    icon: 'cloud-off',
    tone: 'warn',
  },
  AI_BAD_REPLY: {
    title: 'The AI gave an answer I could not use',
    message: 'The reply came back in a shape I could not read, so I stopped instead of guessing.',
    tips: ['Trying again often fixes it.'],
    actions: ['retry', 'try-another'],
    icon: 'alert-triangle',
    tone: 'warn',
  },
  AUTH_REQUIRED: {
    title: 'Please sign in again',
    message: 'Your sign-in has expired, so I could not reach the recipe service.',
    tips: ['Go back and sign in again if the sign-in screen appears.', 'Your saved recipes are still on this phone.'],
    actions: ['retry', 'try-another'],
    icon: 'log-in',
    tone: 'warn',
  },
  PAID_ONLY: {
    title: 'This is a Cooking Assist Plus feature',
    message: 'Smart extras like missing-ingredient workarounds and reading the video itself are part of Plus.',
    tips: ['Plus also keeps your recipes in the cloud so you can open them on any phone.'],
    actions: ['upgrade', 'try-another'],
    icon: 'star',
    tone: 'info',
  },
  PAID_VIDEO: {
    title: 'This video has no captions',
    message: 'On the free plan I read recipes from a video\'s captions. This video has none, and reading the video itself is a Plus feature.',
    tips: [
      'Try a video that shows captions (the CC button in YouTube).',
      'Plus can watch and listen to videos that have no captions.',
    ],
    actions: ['upgrade', 'try-another', 'open-youtube'],
    icon: 'message-square',
    tone: 'info',
  },
  DAILY_LIMIT: {
    title: "You've used today's smart recipes",
    message: 'There is a daily limit on how many recipes the AI can read for you. It frees up again 24 hours after you used it.',
    tips: ['Saved recipes always work, with or without internet.', 'Plus gives you 50 new recipes a day.'],
    actions: ['upgrade', 'try-another'],
    icon: 'clock',
    tone: 'warn',
  },
  VIDEO_LIMIT: {
    title: 'This video has no captions',
    message: 'Without captions the AI has to watch the whole video, and you have used today’s free video read. Videos with captions still work.',
    tips: [
      'Most recipe videos have captions (the CC button in YouTube). Try one of those.',
      'Your free video read comes back 24 hours after you used it. Plus has 10 a day.',
    ],
    actions: ['try-another', 'upgrade', 'open-youtube'],
    icon: 'message-square',
    tone: 'info',
  },
  RECIPE_LIMIT: {
    title: 'You have 5 saved recipes',
    message: 'The free plan keeps 5 recipes at a time. Remove one you have finished with to add this one.',
    tips: ['Plus keeps unlimited recipes, saved in the cloud on every phone you sign in on.'],
    actions: ['manage-recipes', 'upgrade'],
    icon: 'book',
    tone: 'info',
  },
  PLUS_RECIPE_LIMIT: {
    title: 'Your recipe box is full',
    message: 'You have 100 saved recipes. Remove one you have finished with to add this one.',
    tips: [],
    actions: ['manage-recipes'],
    icon: 'book',
    tone: 'info',
  },
  NETWORK: {
    title: 'No internet connection',
    message: 'I could not reach the internet. Check your connection and try again.',
    tips: ['Saved recipes still work without internet.'],
    actions: ['retry'],
    icon: 'wifi-off',
    tone: 'warn',
  },
  CANCELLED: {
    title: 'Cancelled',
    message: 'You stopped this before it finished.',
    tips: [],
    actions: ['try-another'],
    icon: 'x-circle',
    tone: 'info',
  },
  UNKNOWN: {
    title: 'Something unexpected happened',
    message: 'I do not know what went wrong. The details below may help if you report it.',
    tips: ['Try again, or try a different video.'],
    actions: ['retry', 'try-another'],
    icon: 'alert-triangle',
    tone: 'bad',
  },
};

export class AppError extends Error {
  code: ErrorCode;
  /** Technical detail for the report line; never shown as the main message. */
  detail?: string;
  /** Optional video to offer "Open on YouTube" for. */
  videoId?: string;

  constructor(code: ErrorCode, detail?: string, videoId?: string) {
    super(`${code}${detail ? `: ${detail}` : ''}`);
    this.name = 'AppError';
    this.code = code;
    this.detail = detail;
    this.videoId = videoId;
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof Error && e.name === 'AbortError') return new AppError('CANCELLED');
  if (e instanceof TypeError && /network|fetch|failed to/i.test(e.message)) {
    return new AppError('NETWORK', e.message);
  }
  return new AppError('UNKNOWN', e instanceof Error ? e.message : String(e));
}
