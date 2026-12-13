import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { AppText } from './AppText';
import { Feather } from '@expo/vector-icons';
import { color, colors, fonts, radius, shadow, type as t } from '../theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

export function Icon({ name, size = 20, color = colors.ink }: { name: string; size?: number; color?: string }) {
  return <Feather name={name as IconName} size={size} color={color} />;
}

export function Txt({ variant = 'body', style, children, ...rest }: { variant?: keyof typeof t; style?: StyleProp<TextStyle>; children: React.ReactNode } & React.ComponentProps<typeof Text>) {
  return (
    <AppText {...rest} style={[t[variant], style]}>
      {children}
    </AppText>
  );
}

type BtnProps = {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'basil';
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Button({ label, onPress, variant = 'primary', icon, disabled, loading, small, style, testID }: BtnProps) {
  const v = variantStyles[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.btn, small && styles.btnSmall, v.box, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }, disabled && { opacity: 0.45 }, style]}
    >
      {loading ? <ActivityIndicator color={v.text} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={v.text} /> : null}
      <AppText maxFontSizeMultiplier={1.3} style={[styles.btnText, small && { fontSize: 14 }, { color: v.text }]}>{label}</AppText>
    </Pressable>
  );
}

// Mapped onto the Cooking Assist button types (Figma "Button": Primary / Secondary / Tertiary / Dark).
const variantStyles = {
  primary: { box: { backgroundColor: color.primary } as ViewStyle, text: color.onPrimary },
  basil: { box: { backgroundColor: color.primary } as ViewStyle, text: color.onPrimary },
  secondary: { box: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.outline } as ViewStyle, text: color.text },
  ghost: { box: { backgroundColor: 'transparent' } as ViewStyle, text: color.primary },
  danger: { box: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.error } as ViewStyle, text: color.error },
};

export function IconButton({ name, onPress, label, color = colors.ink, size = 22, testID }: { name: string; onPress?: () => void; label: string; color?: string; size?: number; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}>
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'tomato' | 'basil' | 'saffron'; icon?: string }) {
  const map = {
    neutral: { bg: colors.line, fg: colors.inkSoft },
    tomato: { bg: colors.tomatoTint, fg: colors.tomatoDark },
    basil: { bg: colors.basilTint, fg: colors.basil },
    saffron: { bg: colors.saffronTint, fg: '#8A5F08' },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg }]}>
      {icon ? <Icon name={icon} size={13} color={map.fg} /> : null}
      <AppText style={[styles.pillText, { color: map.fg }]}>{label}</AppText>
    </View>
  );
}

export function Banner({ tone, icon, title, children }: { tone: 'saffron' | 'basil' | 'tomato'; icon: string; title?: string; children?: React.ReactNode }) {
  const map = { saffron: [colors.saffronTint, '#8A5F08'], basil: [colors.basilTint, colors.basil], tomato: [colors.tomatoTint, colors.tomatoDark] }[tone];
  return (
    <View style={[styles.banner, { backgroundColor: map[0] }]}>
      <Icon name={icon} size={18} color={map[1]} />
      <View style={{ flex: 1 }}>
        {title ? <AppText style={[styles.bannerTitle, { color: map[1] }]}>{title}</AppText> : null}
        {children ? <AppText style={[t.bodySoft, { color: map[1], fontSize: 14, lineHeight: 20 }]}>{children}</AppText> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 56, paddingHorizontal: 20, borderRadius: radius.card },
  btnSmall: { minHeight: 44, paddingHorizontal: 14, borderRadius: radius.button },
  btnText: { fontFamily: fonts.bold, fontSize: 17 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  card: { backgroundColor: colors.card, borderRadius: radius.card, padding: 16, borderWidth: 1, borderColor: colors.line },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontFamily: fonts.bold, fontSize: 12 },
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.card, alignItems: 'flex-start' },
  bannerTitle: { fontFamily: fonts.bold, fontSize: 14, marginBottom: 2 },
});
