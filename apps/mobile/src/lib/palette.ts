/**
 * Anthony's colours: the single source for every colour in the app.
 * Franciscan brown, lily cream, sanctuary-lamp red and a little gold.
 *
 * Kept free of React Native imports so `npm run contrast` can check every
 * text/background pair against WCAG AA in both modes.
 */

export const light = {
  /** Lily cream: the page. */
  background: '#FBF8F2',
  surface: '#FFFFFF',
  surfaceAlt: '#F3ECDF',
  text: '#2B2018',
  muted: '#6B5E52',
  border: '#E5DACA',

  /** Franciscan brown: headers, links, selected controls, icons. */
  primary: '#6B4A2E',
  onPrimary: '#FFFFFF',
  primarySoft: '#F1E7DA',

  /** Sanctuary-lamp red: primary buttons and "Happening now". */
  accent: '#B3261E',
  onAccent: '#FFFFFF',
  accentSoft: '#FBE6E3',
  /** Red for text (e.g. "Happening now") on background, surface or accentSoft. */
  accentText: '#A12219',

  /** Soft gold, for decoration only (borders, dividers): too light for text on cream. */
  highlight: '#C9A227',
  /** Darker gold for small gold text and icons. */
  highlightText: '#7D6114',

  success: '#2E6B3C',
  warningBg: '#FFF2D9',
  warningText: '#6E4B00',
  danger: '#A12219',
  shadow: '#2B2018',
};

export const dark: typeof light = {
  /** Deep warm brown-black. */
  background: '#1A1410',
  surface: '#241C16',
  surfaceAlt: '#2F251D',
  text: '#F4EDE3',
  muted: '#BFB1A2',
  border: '#3B2F25',

  primary: '#E0BE98',
  onPrimary: '#1A1410',
  primarySoft: '#3A2C20',

  accent: '#C4342A',
  onAccent: '#FFFFFF',
  accentSoft: '#3D1E1A',
  accentText: '#FF9A8F',

  highlight: '#D4B044',
  highlightText: '#E2C468',

  success: '#8FD19E',
  warningBg: '#3A2F14',
  warningText: '#F2D58C',
  danger: '#FF9A8F',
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
    { fg: 'accent' as Token, bg, min: 3, use: 'red button edge vs page' },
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
