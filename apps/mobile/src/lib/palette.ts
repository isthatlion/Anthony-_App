/**
 * Anthony's colours: the single source for every colour in the app.
 * From the "church aesthetic" palette: near-black #0C0E0C, olive #333223, deep green #2A3A2F
 * and antique gold #A08B63. Dark mode uses them almost as they are; light mode adds a
 * parchment background tinted from the gold, with deep green as the main colour.
 *
 * Kept free of React Native imports so `npm run contrast` can check every
 * text/background pair against WCAG AA in both modes.
 */

export const light = {
  /** Parchment: the page. */
  background: '#F4F1EA',
  surface: '#FFFFFF',
  surfaceAlt: '#E9E4D8',
  text: '#0C0E0C',
  muted: '#5E5A4A',
  border: '#DDD6C6',

  /** Deep green: headers, links, selected controls, icons. */
  primary: '#2A3A2F',
  onPrimary: '#FFFFFF',
  primarySoft: '#E3E8E1',

  /** Primary buttons. */
  accent: '#2A3A2F',
  onAccent: '#FFFFFF',
  /** Antique gold, darkened to read on parchment: "Happening now". */
  accentSoft: '#EFE8D8',
  accentText: '#6E5A36',

  /** Antique gold, for decoration only (borders, dividers): too light for text on parchment. */
  highlight: '#A08B63',
  /** Darker gold for small gold text and icons. */
  highlightText: '#6E5A36',

  success: '#2E6B3C',
  warningBg: '#FFF2D9',
  warningText: '#6E4B00',
  danger: '#A12219',
  shadow: '#0C0E0C',
};

export const dark: typeof light = {
  /** Near-black. */
  background: '#0C0E0C',
  surface: '#171A16',
  /** Olive. */
  surfaceAlt: '#333223',
  text: '#EDE8DC',
  muted: '#B5AC98',
  border: '#333223',

  /** Antique gold, lightened for text on black. */
  primary: '#C2AE86',
  onPrimary: '#0C0E0C',
  /** Deep green. */
  primarySoft: '#2A3A2F',

  /** Antique gold buttons with black text. */
  accent: '#A08B63',
  onAccent: '#0C0E0C',
  accentSoft: '#2A3A2F',
  accentText: '#D9C79F',

  highlight: '#A08B63',
  highlightText: '#C2AE86',

  success: '#9CC9A6',
  warningBg: '#3A3018',
  warningText: '#F2D58C',
  danger: '#F2A08F',
  shadow: '#000000',
};

export type Colors = typeof light;
type Token = keyof Colors;

/**
 * Every foreground/background pair the app draws. `min` is 4.5 for text,
 * 3 for icons, borders of selected controls and other non-text graphics.
 */
export const CONTRAST_PAIRS: { fg: Token; bg: Token; min: number; use: string }[] = [
  ...(['background', 'surface'] as const).flatMap((bg) => [
    { fg: 'text' as Token, bg, min: 4.5, use: 'body text' },
    { fg: 'muted' as Token, bg, min: 4.5, use: 'secondary text' },
    { fg: 'primary' as Token, bg, min: 4.5, use: 'links, headers' },
    { fg: 'accentText' as Token, bg, min: 4.5, use: '"Happening now"' },
    { fg: 'highlightText' as Token, bg, min: 4.5, use: 'gold notes' },
    { fg: 'success' as Token, bg, min: 4.5, use: 'verified badge' },
    { fg: 'danger' as Token, bg, min: 4.5, use: 'errors' },
    { fg: 'accent' as Token, bg, min: 3, use: 'button edge vs page' },
  ]),
  { fg: 'muted', bg: 'surfaceAlt', min: 4.5, use: 'segmented control, neutral pill' },
  { fg: 'text', bg: 'surfaceAlt', min: 4.5, use: 'segmented control' },
  { fg: 'onPrimary', bg: 'primary', min: 4.5, use: 'selected chip' },
  { fg: 'onAccent', bg: 'accent', min: 4.5, use: 'primary button' },
  { fg: 'primary', bg: 'primarySoft', min: 4.5, use: 'secondary button, info banner' },
  { fg: 'accentText', bg: 'accentSoft', min: 4.5, use: '"Now" pill' },
  { fg: 'warningText', bg: 'warningBg', min: 4.5, use: 'warnings' },
  { fg: 'text', bg: 'warningBg', min: 4.5, use: 'change notices' },
];
