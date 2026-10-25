/**
 * Anthony's colours: the single source for every colour in the app.
 * A Marian palette: white #FFFFFF, light grey #ECECEC, pale sky blue #D1EAF6, black #000000
 * and navy #11255A. Light mode is a grey page with white cards and navy; dark mode is black
 * with navy and pale blue. A brighter blue marks "Happening now" in both.
 *
 * Kept free of React Native imports so `npm run contrast` can check every
 * text/background pair against WCAG AA in both modes.
 */

export const light = {
  /** Light grey: the page. */
  background: '#ECECEC',
  surface: '#FFFFFF',
  surfaceAlt: '#DCDCDC',
  text: '#000000',
  muted: '#4B5160',
  border: '#D3D3D3',

  /** Navy: headers, links, selected controls, icons. */
  primary: '#11255A',
  onPrimary: '#FFFFFF',
  /** Pale sky blue. */
  primarySoft: '#D1EAF6',

  /** Navy primary buttons. */
  accent: '#11255A',
  onAccent: '#FFFFFF',
  accentSoft: '#D1EAF6',
  /** A brighter blue for "Happening now", so it stands apart from navy links. */
  accentText: '#1D4E9E',

  /** Mid blue, for decoration only (borders, dividers). */
  highlight: '#6F9AC4',
  highlightText: '#1D4E9E',
  /** Gold, for the Holy Days & Holy Week outline only. Decoration, never text. */
  gold: '#C9A227',
  /** Deeper gold for the logo's ring and north point on light backgrounds (4.9:1 on white; plain gold is 2.4:1). Decoration only. */
  goldOnLight: '#8A6D25',

  success: '#2E6B3C',
  warningBg: '#FFF2D9',
  warningText: '#6E4B00',
  danger: '#A12219',
  shadow: '#000000',
};

export const dark: typeof light = {
  /** Black. */
  background: '#000000',
  surface: '#0D1220',
  surfaceAlt: '#1A2340',
  /** Light grey text. */
  text: '#ECECEC',
  muted: '#A9B4C8',
  border: '#1E2A4A',

  /** Pale sky blue. */
  primary: '#D1EAF6',
  onPrimary: '#000000',
  /** Navy. */
  primarySoft: '#11255A',

  /** Pale-blue buttons with navy text. */
  accent: '#D1EAF6',
  onAccent: '#11255A',
  accentSoft: '#11255A',
  accentText: '#9FD3F2',

  highlight: '#5C7FB8',
  highlightText: '#B9DDF2',
  gold: '#D4B044',
  /** The logo on light surfaces only (dark mode shows the dark-background logo). */
  goldOnLight: '#8A6D25',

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
