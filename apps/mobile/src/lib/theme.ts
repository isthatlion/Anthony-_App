import { dark, light, type Colors } from './palette';
import { useSettings } from './settings';

export type { Colors };

/** Colours for the current scheme: the phone's, unless Settings → Appearance overrides it. */
export function useColors(): Colors {
  return useSettings().scheme === 'dark' ? dark : light;
}

/**
 * Merriweather for headings (warm, sturdy serif); Atkinson Hyperlegible for body text and
 * times (designed for low-vision readers). Loaded in the root layout. Custom fonts don't
 * respond to fontWeight, so bold text uses `font.bold` rather than fontWeight.
 */
export const font = {
  serif: 'Merriweather_700Bold',
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};

/** Back-compatible alias for headings. */
export const serif = font.serif;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

/** Sizes are generous: many users are older. System font scaling stays on. */
export const type = {
  title: { fontSize: 28, lineHeight: 36, fontFamily: font.serif },
  heading: { fontSize: 22, lineHeight: 29, fontFamily: font.serif },
  subheading: { fontSize: 19, lineHeight: 25, fontFamily: font.bold },
  body: { fontSize: 18, lineHeight: 25, fontFamily: font.regular },
  small: { fontSize: 16, lineHeight: 22, fontFamily: font.regular },
};

/** Minimum touch target (points). */
export const TAP = 48;
