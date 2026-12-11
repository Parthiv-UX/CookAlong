import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fonts, radius, shadow, type as t } from '../theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

export function Icon({ name, size = 20, color = colors.ink }: { name: string; size?: number; color?: string }) {
  return <Feather name={name as IconName} size={size} color={color} />;
}

export function Txt({ variant = 'body', style, children, ...rest }: { variant?: keyof typeof t; style?: StyleProp<TextStyle>; children: React.ReactNode } & React.ComponentProps<typeof Text>) {
  return (
    <Text {...rest} style={[t[variant], style]}>
      {children}
    </Text>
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
      <Text style={[styles.btnText, small && { fontSize: 14 }, { color: v.text }]}>{label}</Text>
    </Pressable>
  );
}

const variantStyles = {
  primary: { box: { backgroundColor: colors.tomato } as ViewStyle, text: colors.white },
  basil: { box: { backgroundColor: colors.basil } as ViewStyle, text: colors.white },
  secondary: { box: { backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line } as ViewStyle, text: colors.ink },
  ghost: { box: { backgroundColor: 'transparent' } as ViewStyle, text: colors.tomato },
  danger: { box: { backgroundColor: colors.tomatoTint } as ViewStyle, text: colors.tomatoDark },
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
      <Text style={[styles.pillText, { color: map.fg }]}>{label}</Text>
    </View>
  );
}

export function Banner({ tone, icon, title, children }: { tone: 'saffron' | 'basil' | 'tomato'; icon: string; title?: string; children?: React.ReactNode }) {
  const map = { saffron: [colors.saffronTint, '#8A5F08'], basil: [colors.basilTint, colors.basil], tomato: [colors.tomatoTint, colors.tomatoDark] }[tone];
  return (
    <View style={[styles.banner, { backgroundColor: map[0] }]}>
      <Icon name={icon} size={18} color={map[1]} />
      <View style={{ flex: 1 }}>
        {title ? <Text style={[styles.bannerTitle, { color: map[1] }]}>{title}</Text> : null}
        {children ? <Text style={[t.bodySoft, { color: map[1], fontSize: 14, lineHeight: 20 }]}>{children}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, paddingHorizontal: 20, borderRadius: radius.md },
  btnSmall: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.sm },
  btnText: { fontFamily: fonts.bold, fontSize: 16 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.line, ...shadow },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontFamily: fonts.bold, fontSize: 12 },
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' },
  bannerTitle: { fontFamily: fonts.bold, fontSize: 14, marginBottom: 2 },
});
