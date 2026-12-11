/**
 * No-AI recipe reader for videos whose creator wrote the recipe in the description or a comment.
 * Deliberately conservative: it returns null unless it finds a clear Ingredients list AND a Method list.
 */
import { parseClock } from './recipe';

export type ParsedRecipe = {
  ingredients: { name: string; quantity?: string; note?: string }[];
  steps: { text: string; timers: { label: string; seconds: number }[]; startSec?: number; endSec?: number }[];
};

const ING_HEAD = /^\s*(?:[#*_\-–—•\s]*)(?:ingredients?|what you(?:'| a)?ll need|you(?:'| wi)?ll need|shopping list)\b[^\n]*$/i;
const METHOD_HEAD = /^\s*(?:[#*_\-–—•\s]*)(?:method|directions?|instructions?|steps?|preparation|procedure|how to (?:make|cook)(?: it)?)\b[^\n]*$/i;
const SUB_HEAD = /^\s*(?:for (?:the )?[\w\s'&-]{2,40}|[A-Z][\w\s'&-]{2,30}):\s*$/;
const NOISE = /(https?:\/\/|www\.|subscribe|follow me|instagram|facebook|tiktok|twitter|patreon|sponsor|business inquir|affiliate|music by|©|#\w+)/i;
const UNITS = '(?:cups?|c|tbsps?|tablespoons?|tsps?|teaspoons?|g|grams?|kg|kilograms?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|oz|ounces?|lbs?|pounds?|cloves?|pinch(?:es)?|dash(?:es)?|cans?|sticks?|slices?|bunch(?:es)?|sprigs?|pieces?|large|medium|small)';
const QTY = new RegExp(`^((?:\\d+\\s+)?(?:\\d+[\\d/.,]*|[¼½¾⅓⅔⅛])(?:\\s*[-–]\\s*(?:\\d+[\\d/.,]*|[¼½¾⅓⅔⅛]))?\\s*(?:${UNITS}\\b\\.?)?(?:\\s*\\([^)]*\\))?)\\s+(?:of\\s+)?(.+)$`, 'i');

function stripBullet(l: string) {
  return l.replace(/^\s*(?:[-–—•*·▪●◦►✓✔]|\d+[.)]|step\s*\d+[:.)-]?)\s*/i, '').trim();
}

export function parseDuration(text: string): { label: string; seconds: number }[] {
  const out: { label: string; seconds: number }[] = [];
  const re = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const hi = parseFloat(m[2] ?? m[1]);
    const unit = m[3].toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
    const seconds = Math.round(hi * mult);
    if (seconds < 60) continue; // skip "30 seconds" style quick actions
    const before = text.slice(0, m.index).toLowerCase();
    if (!/(simmer|boil|bake|roast|rest|chill|marinat|cook|fry|steam|proof|rise|cool|freez|refrigerat|soak|wait|let|leave|sit|set|reduce|grill|broil|sauté|saute|braise|slow|pressure|heat)/.test(before.slice(-80) + ' ' + text.slice(m.index, m.index + 40).toLowerCase())) continue;
    out.push({ label: guessTimerLabel(text), seconds });
  }
  return out.slice(0, 2);
}

function guessTimerLabel(step: string): string {
  const v = step.match(/\b(simmer|boil|bake|roast|rest|chill|marinate|cook|fry|steam|proof|cool|freeze|refrigerate|soak|reduce|grill|braise)\w*/i);
  const word = v ? v[1].toLowerCase() : 'wait';
  const labels: Record<string, string> = { simmer: 'Simmer', boil: 'Boil', bake: 'Bake', roast: 'Roast', rest: 'Rest', chill: 'Chill', marinate: 'Marinate', cook: 'Cook', fry: 'Fry', steam: 'Steam', proof: 'Proof', cool: 'Cool', freeze: 'Freeze', refrigerate: 'Refrigerate', soak: 'Soak', reduce: 'Reduce', grill: 'Grill', braise: 'Braise', wait: 'Wait' };
  return labels[word] ?? 'Timer';
}

export function splitQuantity(line: string): { name: string; quantity?: string; note?: string } {
  let text = line.trim();
  let note: string | undefined;
  const comma = text.indexOf(',');
  if (comma > 2) {
    note = text.slice(comma + 1).trim() || undefined;
    text = text.slice(0, comma).trim();
  }
  const m = text.match(QTY);
  if (m) return { quantity: m[1].trim(), name: m[2].trim(), note };
  return { name: text, note };
}

export type Chapter = { startSec: number; title: string };

export function parseChapters(description: string): Chapter[] {
  const chapters: Chapter[] = [];
  for (const line of description.split(/\r?\n/)) {
    const m = line.match(/^\s*[(\[]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*[-–—:|]?\s*(.+?)\s*$/);
    if (!m) continue;
    const sec = parseClock(m[1]);
    if (sec === undefined) continue;
    chapters.push({ startSec: sec, title: m[2] });
  }
  // YouTube chapters must start at 0:00 and ascend.
  if (chapters.length < 3 || chapters[0].startSec !== 0) return [];
  for (let i = 1; i < chapters.length; i++) if (chapters[i].startSec <= chapters[i - 1].startSec) return [];
  return chapters;
}

export function parseWrittenRecipe(text: string, opts: { chapters?: Chapter[]; durationSec?: number } = {}): ParsedRecipe | null {
  const lines = text.split(/\r?\n/);
  let mode: 'none' | 'ing' | 'method' = 'none';
  const ingLines: string[] = [];
  const stepLines: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (ING_HEAD.test(line) && line.length < 60) {
      mode = 'ing';
      const after = line.replace(/^[^:]*:\s*/, '');
      if (after && after !== line && !ING_HEAD.test(after)) ingLines.push(after);
      continue;
    }
    if (METHOD_HEAD.test(line) && line.length < 60) {
      mode = 'method';
      continue;
    }
    if (NOISE.test(line)) {
      if (mode !== 'none' && stepLines.length + ingLines.length > 0 && /subscribe|follow|instagram|http/i.test(line)) mode = 'none';
      continue;
    }
    if (mode === 'ing') {
      if (SUB_HEAD.test(line)) continue;
      if (line.length > 90) {
        // A paragraph inside the ingredients block usually means the list ended.
        mode = 'none';
        continue;
      }
      ingLines.push(stripBullet(line));
    } else if (mode === 'method') {
      if (SUB_HEAD.test(line)) continue;
      const s = stripBullet(line);
      if (s.length >= 12) stepLines.push(s);
    }
  }

  const ingredients = ingLines.filter((l) => l.length >= 2 && l.length <= 90).map(splitQuantity);
  if (ingredients.length < 3 || stepLines.length < 2) return null;

  let steps: ParsedRecipe['steps'] = stepLines.map((t) => ({ text: t, timers: parseDuration(t).map((d) => d) }));

  // Timing from chapters only when they plainly match the steps one-to-one.
  const ch = (opts.chapters ?? []).filter((c) => !/^(intro|introduction|ingredients?|outro|recap|thanks|thank you|final|conclusion|tasting|taste test|bloopers)\b/i.test(c.title));
  if (ch.length === steps.length) {
    const all = opts.chapters ?? [];
    steps = steps.map((s, i) => {
      const startSec = ch[i].startSec;
      const nextRaw = all.find((c) => c.startSec > startSec);
      return { ...s, startSec, endSec: nextRaw?.startSec ?? opts.durationSec };
    });
  }

  return { ingredients, steps };
}
