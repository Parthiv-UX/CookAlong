import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Cooking Assist design tokens — copied 1:1 from the Figma file "Inclusive Design" → page "Design System"
 * (local variables + text styles "CA/…"). If you change a value in Figma, change it here too.
 *
 * Principles (from the Foundations frame):
 *  - Glanceable at ~1.5 m: quantities 20 px bold, step titles 30 px.
 *  - Big targets: cooking controls are 64 px tall.
 *  - Never colour alone: every state has an icon and a word.
 *  - Voice ≈ touch: every voice action has a touch action; mic state always visible.
 *  - Name the source: "From recipe" vs "Cooking suggestion — not from the original recipe".
 */
export const color = {
  primary: '#245C45', // Next, primary actions, progress
  primaryPressed: '#183F2F',
  primaryContainer: '#DDE9E1', // Repeat, voice understood, current step
  primaryContainerActive: '#BFD6C7', // pressed tonal
  primaryInk: '#0F3324', // text on primary container
  onPrimary: '#FFFFFF',
  background: '#FAF9F6', // all screens
  surface: '#FFFFFF', // cards, lists, sheets
  surfaceMuted: '#F1EFEA', // mic badge off, privacy note
  text: '#1D211F',
  textSecondary: '#545B57',
  outline: '#C9C5BC', // secondary button + input borders
  divider: '#E4E1DA', // row separators only
  progressUpcoming: '#DDDAD3',
  saffron: '#E0912F', // timer + highlight only
  saffronContainer: '#FBEBD5',
  saffronInk: '#7A3E00',
  suggestionSlate: '#E5ECF3', // cooking-suggestion card
  slateInk: '#263F5C',
  error: '#B23A2E',
  successOnDark: '#9FD3B4', // step segment on the video timeline
  toastBg: '#1D211F',
  liveIndicator: '#3DDC84', // hands-free live dot
  videoBg: '#2A2725',
  scrim: 'rgba(29,33,31,0.45)',
} as const;

export const space = { s4: 4, s8: 8, s12: 12, s16: 16, s24: 24, s32: 32, s48: 48 } as const;
export const radius = { thumb: 10, button: 14, card: 16, container: 20, pill: 999 } as const;

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** Figma text styles "CA/…". letterSpacing -1.5 % is converted to px per size. */
const ls = (size: number) => -(size * 0.015);
export const text = {
  display: { fontFamily: font.bold, fontSize: 32, lineHeight: 38, letterSpacing: ls(32), color: color.text },
  stepTitle: { fontFamily: font.bold, fontSize: 30, lineHeight: 36, letterSpacing: ls(30), color: color.text },
  section: { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, color: color.text },
  quantity: { fontFamily: font.bold, fontSize: 20, lineHeight: 24, color: color.text },
  instruction: { fontFamily: font.regular, fontSize: 18, lineHeight: 26, color: color.textSecondary },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: color.text },
  bodyMedium: { fontFamily: font.medium, fontSize: 16, lineHeight: 24, color: color.text },
  supporting: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.textSecondary },
  label: { fontFamily: font.semibold, fontSize: 13, lineHeight: 18, color: color.text },
  caption: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16, color: color.textSecondary },
  button: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22, color: color.text },
  buttonNext: { fontFamily: font.semibold, fontSize: 20, lineHeight: 24, color: color.onPrimary },
  timer: { fontFamily: font.bold, fontSize: 88, lineHeight: 92, letterSpacing: ls(88), color: color.text, fontVariant: ['tabular-nums'] },
  answer: { fontFamily: font.bold, fontSize: 40, lineHeight: 46, letterSpacing: ls(40), color: color.text },
} satisfies Record<string, TextStyle>;

/** Elevation "Overlay · cards over the video": 0 6 24 / 16 % + 0 1 3 / 8 %. */
export const overlayShadow = Platform.select<ViewStyle>({
  android: { elevation: 8 },
  default: { shadowColor: '#141717', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
}) as ViewStyle;

/** Minimum touch target from the accessibility audit (WCAG 2.5.5 / Material). */
export const MIN_TARGET = 44;
export const CONTROL_HEIGHT = 64;

// ---------------------------------------------------------------------------------------------
// Compatibility layer for the screens that were not redesigned in Figma (account, payments,
// settings). They keep their structure but now draw from the Cooking Assist palette and Inter.
// ---------------------------------------------------------------------------------------------
export const colors = {
  bg: color.background,
  card: color.surface,
  ink: color.text,
  inkSoft: color.textSecondary,
  inkFaint: '#8A8F8B',
  line: color.divider,
  tomato: color.primary,
  tomatoDark: color.primaryPressed,
  tomatoTint: color.primaryContainer,
  basil: color.primary,
  basilTint: color.primaryContainer,
  saffron: color.saffron,
  saffronTint: color.saffronContainer,
  night: color.toastBg,
  white: '#FFFFFF',
  error: color.error,
};

export const fonts = {
  display: font.bold,
  displayBold: font.bold,
  body: font.regular,
  medium: font.medium,
  bold: font.semibold,
};

export const type: Record<string, TextStyle> = {
  hero: text.display,
  h1: { ...text.display, fontSize: 26, lineHeight: 32 },
  h2: text.section,
  stepText: { ...text.instruction, color: color.text },
  body: text.body,
  bodySoft: { ...text.body, fontSize: 15, lineHeight: 22, color: color.textSecondary },
  label: text.label,
  caption: { ...text.caption, fontFamily: font.medium, fontSize: 13, lineHeight: 18 },
  button: { ...text.button, color: color.onPrimary },
};

export const shadow = Platform.select({
  android: { elevation: 1 },
  default: { shadowColor: '#141717', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
}) as object;
