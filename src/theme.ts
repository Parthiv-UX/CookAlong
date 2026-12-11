import { Platform, type TextStyle } from 'react-native';

export const colors = {
  bg: '#FAF4E8', // warm paper
  card: '#FFFFFF',
  ink: '#2A2118',
  inkSoft: '#6E6052',
  inkFaint: '#A09282',
  line: '#EBDFC9',
  tomato: '#D5472B',
  tomatoDark: '#B23A22',
  tomatoTint: '#FBE7E0',
  basil: '#35684A',
  basilTint: '#E4F0E7',
  saffron: '#D99A1B',
  saffronTint: '#FBF0D2',
  night: '#1B1510',
  white: '#FFFFFF',
};

export const fonts = {
  display: 'Fraunces_600SemiBold',
  displayBold: 'Fraunces_700Bold',
  body: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  bold: 'DMSans_700Bold',
};

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };
export const space = (n: number) => n * 4;

export const type: Record<string, TextStyle> = {
  hero: { fontFamily: fonts.displayBold, fontSize: 34, lineHeight: 38, color: colors.ink, letterSpacing: -0.5 },
  h1: { fontFamily: fonts.display, fontSize: 26, lineHeight: 31, color: colors.ink, letterSpacing: -0.3 },
  h2: { fontFamily: fonts.display, fontSize: 20, lineHeight: 25, color: colors.ink },
  stepText: { fontFamily: fonts.medium, fontSize: 21, lineHeight: 30, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.ink },
  bodySoft: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  label: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: colors.inkSoft, letterSpacing: 0.6, textTransform: 'uppercase' },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: colors.white },
};

export const shadow = Platform.select({
  android: { elevation: 2 },
  default: { shadowColor: '#5A3E1B', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
}) as object;
