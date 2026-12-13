/**
 * The one Text the app uses. It caps how far Android's "font size" setting can enlarge text, so big-font
 * phones still get bigger text without labels breaking mid-word or spilling out of their buttons.
 *
 *   body text      up to 1.6×  (reading matters most)
 *   labels / chips up to 1.3×  (they sit inside fixed controls)
 *
 * Web previews can imitate a phone's font setting with EXPO_PUBLIC_PREVIEW_FONT_SCALE=1.3 (used only by
 * the screenshot checks in scripts/; phones ignore it).
 */
import React from 'react';
import { PixelRatio, Platform, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

const PREVIEW = Platform.OS === 'web' ? Number(process.env.EXPO_PUBLIC_PREVIEW_FONT_SCALE || 1) || 1 : 1;

/** On the web preview only: enlarge like Android would, respecting the same cap. */
export function previewFont(style: StyleProp<TextStyle>, max: number): StyleProp<TextStyle> {
  if (PREVIEW === 1) return style;
  const f = StyleSheet.flatten(style) ?? {};
  const k = Math.min(PREVIEW, max);
  return [style, { fontSize: (f.fontSize ?? 14) * k, ...(f.lineHeight ? { lineHeight: f.lineHeight * k } : null) }];
}

/** The phone's font-size setting (1 = default). The web preview reports the simulated value. */
export function fontScale(): number {
  return Platform.OS === 'web' ? PREVIEW : PixelRatio.getFontScale();
}

export function AppText({ maxFontSizeMultiplier = 1.6, style, ...rest }: React.ComponentProps<typeof Text>) {
  return <Text maxFontSizeMultiplier={maxFontSizeMultiplier} {...rest} style={previewFont(style, maxFontSizeMultiplier)} />;
}
