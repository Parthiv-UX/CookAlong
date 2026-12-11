/**
 * Turns what the recogniser heard into a cooking command. Pure, no React, fully unit-tested.
 *
 * Design rules (Figma → Design System → "04 · Voice state flow" and the case study):
 *  - Hands-free only acts after the wake phrase "Hey Cook".
 *  - After a command there is an 8 s follow-up window in which a bare command ("next") works
 *    without repeating "Hey Cook". After it closes, a bare "Next" is ignored.
 *  - Every voice command has a touch equivalent on screen.
 */
export type Intent =
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'repeat' }
  | { type: 'pause' }
  | { type: 'play' }
  | { type: 'startTimer' }
  | { type: 'pauseTimer' }
  | { type: 'addTime'; minutes: number }
  | { type: 'showSteps' }
  | { type: 'closeSteps' }
  | { type: 'goToStep'; step: number } // 1-based, as spoken
  | { type: 'whatsNext' }
  | { type: 'howMuch'; query: string }
  | { type: 'substitute'; query: string }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'handsFreeOff' }
  | { type: 'unknown'; heard: string };

export const FOLLOW_UP_MS = 8000;

/**
 * Accept the common ways Android's recogniser writes "Hey Cook" in Indian and other English accents.
 * Deliberately excludes "book"/"look" so everyday talk ("hey look") does not wake it.
 */
const WAKE = /\b(?:hey|hay|hi|hai|he|a|ok(?:ay)?|hello)[\s,.!-]*(?:cook|cooke|cooks|kook|kuk|cuk|cuke|koo?k)\b[\s,.!?:-]*/i;

/** If the text contains the wake phrase, return what was said after it ('' if nothing yet). Otherwise null. */
export function afterWake(heard: string): string | null {
  const m = WAKE.exec(heard);
  if (!m) return null;
  return heard.slice(m.index + m[0].length).trim();
}

const NUM: Record<string, number> = {
  one: 1, won: 1, first: 1, two: 2, to: 2, too: 2, second: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4, five: 5, fifth: 5,
  six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9, ten: 10, tenth: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, a: 1, an: 1,
};
function num(w: string | undefined): number | undefined {
  if (!w) return undefined;
  if (/^\d+$/.test(w)) return parseInt(w, 10);
  return NUM[w.toLowerCase()];
}

function clean(s: string): string {
  return s
    .toLowerCase()
    .replace(/[“”"’']/g, (c) => (c === '’' || c === "'" ? "'" : ''))
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\b(please|can you|could you|now|just|ok(?:ay)?|um+|uh+|so)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strip filler around an ingredient name: "of the turmeric do i add" → "turmeric". */
function ingredientQuery(s: string): string {
  return s
    .replace(/\b(do|does|should|shall|i|we|you|need|to|add|put|use|in|into|this|step|the|of|some|there|is|are|goes?|it|for|recipe|have)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCommand(raw: string): Intent {
  const t = clean(raw);
  if (!t) return { type: 'unknown', heard: raw };

  // Questions first: they contain words like "next" and "add" that would otherwise match commands.
  let m = t.match(/\bhow (?:much|many)\b(.*)$/);
  if (m) {
    const q = ingredientQuery(m[1]);
    return q ? { type: 'howMuch', query: q } : { type: 'unknown', heard: raw };
  }
  m = t.match(/\b(?:what(?:'s| is)? the )?(?:quantity|amount) (?:of )?(.+)$/);
  if (m) return { type: 'howMuch', query: ingredientQuery(m[1]) };

  m =
    t.match(/\b(?:instead of|substitute (?:for )?|replacement for|replace|swap(?: out)?|alternative (?:to|for))\s+(.+)$/) ??
    t.match(/\b(?:i )?(?:don't|do not|dont) have (?:any )?(.+)$/) ??
    t.match(/\bno (.+?)(?: at home| with me)?$/) ??
    t.match(/\bcan i (?:use|skip) .*?(?:instead of|for|without) (.+)$/) ??
    t.match(/\bwithout (.+)$/);
  if (m && !/\btimer\b/.test(t)) {
    const q = ingredientQuery(m[1]);
    if (q) return { type: 'substitute', query: q };
  }

  if (/\bwhat(?:'s| is)? (?:next|after this|coming up)\b|\bwhat comes next\b|\bwhat do i do next\b/.test(t)) return { type: 'whatsNext' };

  // Hands-free off.
  if (/\b(stop listening|hands ?free off|turn off hands ?free|mic off|stop the mic|go to sleep)\b/.test(t)) return { type: 'handsFreeOff' };

  // Timer.
  if (/\b(start|set|begin|run)\b.*\btimer\b|\btimer (start|on|go)\b/.test(t)) return { type: 'startTimer' };
  if (/\b(pause|stop|hold)\b.*\btimer\b|\btimer (pause|stop|off)\b/.test(t)) return { type: 'pauseTimer' };
  m = t.match(/\b(?:add|plus|another|one more|extra|give me)\s+(\w+)?\s*(?:more )?(?:minute|minutes|min|mins)\b/) ?? t.match(/\b(\w+) more (?:minute|minutes|min|mins)\b/);
  if (m) return { type: 'addTime', minutes: Math.min(30, num(m[1]) ?? 1) };

  // Step overview.
  if (/\b(close|hide)\b.*\b(steps?|list|overview|this)\b|^close$|^cancel$/.test(t)) return { type: 'closeSteps' };
  if (/\b(show|open|see|list)\b.*\bsteps?\b|^(all )?steps$|\boverview\b/.test(t)) return { type: 'showSteps' };

  m = t.match(/\b(?:go|jump|skip|move|take me)?\s*(?:to|back to)?\s*step (?:number )?(\w+)\b/);
  if (m && num(m[1])) return { type: 'goToStep', step: num(m[1])! };

  // Navigation and playback.
  if (/^(yes|yeah|yep|go|do it|sure|go ahead|jump)$/.test(t)) return { type: 'yes' };
  if (/^(no|nope|stay|stay here|cancel that|never mind)$/.test(t)) return { type: 'no' };
  if (/\b(previous|go back|back|last step|before|undo)\b/.test(t)) return { type: 'previous' };
  if (/\b(repeat|again|replay|one more time|show (?:me )?again|rewind|didn't see)\b/.test(t)) return { type: 'repeat' };
  if (/\b(next|done|finished|go on|move on|carry on|i'm ready|ready|forward|got it)\b/.test(t)) return { type: 'next' };
  if (/\b(pause|stop|hold on|hold|wait)\b/.test(t)) return { type: 'pause' };
  if (/\b(play|resume|continue|keep going|start)\b/.test(t)) return { type: 'play' };

  return { type: 'unknown', heard: raw };
}

/**
 * Decide whether to act on a final recognition result.
 *  - With the wake phrase: act on what follows it ('' = woken but no command yet).
 *  - Without it: only inside the follow-up window (or in one-shot Tap to speak).
 */
export function interpret(heard: string, opts: { now: number; followUntil: number; oneShot: boolean }): { woke: boolean; intent: Intent | null } {
  const after = afterWake(heard);
  if (after !== null) return { woke: true, intent: after ? parseCommand(after) : null };
  if (opts.oneShot || opts.now < opts.followUntil) return { woke: false, intent: parseCommand(heard) };
  return { woke: false, intent: null };
}

/** The words shown in the voice bar after a command: Heard “Next”. */
export function intentLabel(i: Intent): string {
  switch (i.type) {
    case 'next': return 'Next';
    case 'previous': return 'Go back';
    case 'repeat': return 'Again';
    case 'pause': return 'Pause';
    case 'play': return 'Play';
    case 'startTimer': return 'Start the timer';
    case 'pauseTimer': return 'Pause the timer';
    case 'addTime': return `Add ${i.minutes} min`;
    case 'showSteps': return 'Show steps';
    case 'closeSteps': return 'Close';
    case 'goToStep': return `Step ${i.step}`;
    case 'whatsNext': return 'What’s next?';
    case 'howMuch': return `How much ${i.query}?`;
    case 'substitute': return `Swap ${i.query}`;
    case 'yes': return 'Yes';
    case 'no': return 'Stay';
    case 'handsFreeOff': return 'Stop listening';
    case 'unknown': return i.heard;
  }
}
