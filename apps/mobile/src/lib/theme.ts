import { Platform, useColorScheme } from 'react-native';

const light = {
  background: '#F7F4EE',
  surface: '#FFFFFF',
  surfaceAlt: '#EFEAE0',
  text: '#1E2433',
  muted: '#5B6170',
  border: '#E2DBCE',
  accent: '#23407A',
  onAccent: '#FFFFFF',
  accentSoft: '#E3E9F5',
  gold: '#8A6D25',
  warningBg: '#FFF3D6',
  warningText: '#6E4B00',
  nowBg: '#E3F1E6',
  nowText: '#235C30',
  danger: '#9B2C2C',
};

const dark: typeof light = {
  background: '#12151C',
  surface: '#1B1F29',
  surfaceAlt: '#232836',
  text: '#EEF0F4',
  muted: '#A7ADBA',
  border: '#2E3443',
  accent: '#9DB7F0',
  onAccent: '#0E1730',
  accentSoft: '#22304F',
  gold: '#D9BE77',
  warningBg: '#3A2F14',
  warningText: '#F2D58C',
  nowBg: '#183323',
  nowText: '#9AD9A8',
  danger: '#F08A8A',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Serif for headings: calm and traditional, but body text stays in the readable system font. */
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

/** Sizes are generous: many users are older. System font scaling stays on. */
export const type = {
  title: { fontSize: 28, lineHeight: 34, fontFamily: serif },
  heading: { fontSize: 22, lineHeight: 28, fontFamily: serif },
  subheading: { fontSize: 19, lineHeight: 25, fontWeight: '600' as const },
  body: { fontSize: 17, lineHeight: 24 },
  small: { fontSize: 15, lineHeight: 21 },
};

/** Minimum touch target (points). */
export const TAP = 48;
