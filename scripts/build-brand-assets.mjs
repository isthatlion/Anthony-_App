// Builds every Anthony logo file from one place: colours from the app's theme tokens
// (apps/mobile/src/lib/palette.ts), letters from the app's own fonts converted to outlines
// (no live text, so nothing depends on installed fonts), and the approved geometry.
//
//   npm run brand
//
// Writes: assets/brand/*.svg (masters), the app's icon/splash/Android images, the web app's and
// admin site's favicons and touch icons, store images (assets/store/), the social share
// image, and the outline data the in-app <AnthonyLogo> component draws. See CLAUDE.md,
// "Logo & brand assets".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import opentype from 'opentype.js';
import { dark, light } from '../apps/mobile/src/lib/palette.ts';

const ROOT = join(import.meta.dirname, '..');
const out = (rel, data) => {
  const file = join(ROOT, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  return rel;
};

// Colour roles → theme tokens. The halo is the logo's only accent.
const ROLE = {
  background: light.primary, // navy: the brand surface (icon tile, splash, share image)
  mark: light.onPrimary, // lettering and the "A" on the brand surface (the theme's text-on-navy)
  halo: dark.gold, // gold made for dark surfaces
  ink: light.primary, // lettering on light backgrounds, and the one-colour logo
  haloOnLight: light.goldOnLight, // deeper gold that keeps 3:1 on white and the light page
};

// The app's brand fonts (Merriweather for headings, Atkinson Hyperlegible for text).
const fontFile = (pkg, name) => join(ROOT, 'node_modules/@expo-google-fonts', pkg, name.replace(/^[^_]+_/, ''), `${name}.ttf`);
const SERIF = opentype.parse(readFileSync(fontFile('merriweather', 'Merriweather_700Bold')).buffer);
const SANS = opentype.parse(readFileSync(fontFile('atkinson-hyperlegible', 'AtkinsonHyperlegible_700Bold')).buffer);

const n = (x) => Number(x.toFixed(2));

/** A word's outlines, letters `tracking` apart, with the real ink box (not advance widths). */
function outline(font, text, size, tracking = 0) {
  const paths = [];
  let x = 0;
  const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  const glyphs = font.stringToGlyphs(text);
  glyphs.forEach((g, i) => {
    const p = g.getPath(x, 0, size);
    const b = p.getBoundingBox();
    box.x1 = Math.min(box.x1, b.x1); box.y1 = Math.min(box.y1, b.y1);
    box.x2 = Math.max(box.x2, b.x2); box.y2 = Math.max(box.y2, b.y2);
    paths.push(p.toPathData(2));
    // Tracking goes between letters only, so the word has no trailing space to throw off centring.
    x += (g.advanceWidth / font.unitsPerEm) * size + (i < glyphs.length - 1 ? tracking : 0);
  });
  return { d: paths.join(''), box };
}

/**
 * The wordmark: "ANTHONY" in spaced capitals with the halo centred above it.
 * Reference geometry (approved design): word size 36, tracking 10; halo rx 26, ry 7, stroke 6,
 * 8 units above the cap height. Centred on the letters' real ink box.
 */
function wordmarkGeometry() {
  const word = outline(SANS, 'ANTHONY', 36, 10);
  const halo = { rx: 26, ry: 7, stroke: 6, gap: 8 };
  const cx = (word.box.x1 + word.box.x2) / 2;
  const cy = word.box.y1 - halo.gap - halo.ry - halo.stroke / 2;
  const pad = 6;
  const left = Math.min(word.box.x1, cx - halo.rx - halo.stroke / 2) - pad;
  const right = Math.max(word.box.x2, cx + halo.rx + halo.stroke / 2) + pad;
  const top = cy - halo.ry - halo.stroke / 2 - pad;
  const bottom = word.box.y2 + pad;
  // Move everything so the box starts at 0,0.
  return {
    width: n(right - left), height: n(bottom - top),
    halo: { cx: n(cx - left), cy: n(cy - top), rx: halo.rx, ry: halo.ry, stroke: halo.stroke },
    word: { d: word.d, dx: n(-left), dy: n(-top) },
  };
}

/**
 * The mark: a large serif "A" with the halo centred above it. Proportions follow the approved
 * icon, relative to the A's height: halo rx 0.378, ry 0.095, stroke 0.080, gap 0.115.
 * `small` thickens and opens the halo so it survives at favicon and notification sizes.
 */
function markGeometry({ small = false } = {}) {
  const capH = 600; // the A's height, in mark units
  const a = outline(SERIF, 'A', 1000);
  const s = capH / (a.box.y2 - a.box.y1);
  const halo = {
    rx: 0.378 * capH * (small ? 1.08 : 1),
    ry: 0.095 * capH * (small ? 1.45 : 1),
    stroke: 0.08 * capH * (small ? 1.8 : 1),
    gap: 0.115 * capH * (small ? 0.75 : 1),
  };
  const aw = (a.box.x2 - a.box.x1) * s;
  const width = Math.max(aw, 2 * halo.rx + halo.stroke);
  const haloH = 2 * halo.ry + halo.stroke;
  const height = haloH + halo.gap + capH;
  return {
    width: n(width), height: n(height),
    halo: { cx: n(width / 2), cy: n(haloH / 2), rx: n(halo.rx), ry: n(halo.ry), stroke: n(halo.stroke) },
    // The A, scaled to capH, its ink box moved to sit centred under the halo.
    a: { d: a.d, scale: n(s), dx: n((width - aw) / 2 - a.box.x1 * s), dy: n(haloH + halo.gap - a.box.y1 * s) },
  };
}

/** How tall the A is in the app icon, as a share of the tile ("about 60%"); the halo sits above it. */
const ICON_A = Number(process.env.ICON_A ?? 0.56);

const W = wordmarkGeometry();
const M = markGeometry();
const MS = markGeometry({ small: true });

function wordmarkSvg({ text, halo, bg }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.width} ${W.height}" width="${W.width}" height="${W.height}" role="img"><title>Anthony</title>` +
    (bg ? `<rect width="${W.width}" height="${W.height}" fill="${bg}"/>` : '') +
    `<ellipse cx="${W.halo.cx}" cy="${W.halo.cy}" rx="${W.halo.rx}" ry="${W.halo.ry}" fill="none" stroke="${halo}" stroke-width="${W.halo.stroke}"/>` +
    `<path transform="translate(${W.word.dx} ${W.word.dy})" fill="${text}" d="${W.word.d}"/></svg>`;
}

/** The mark inside a square of `size`, fitted to `fraction` of it (by height), or into a circle. */
function markGroup(G, { size, fraction, circle, text, halo }) {
  // Fit by height, or so the whole mark sits inside a centred circle of the given diameter.
  const scale = circle ? (circle * size) / 2 / Math.hypot(G.width / 2, G.height / 2) : (fraction * size) / G.height;
  const tx = (size - G.width * scale) / 2;
  const ty = (size - G.height * scale) / 2;
  return `<g transform="translate(${n(tx)} ${n(ty)}) scale(${n(scale)})">` +
    `<ellipse cx="${G.halo.cx}" cy="${G.halo.cy}" rx="${G.halo.rx}" ry="${G.halo.ry}" fill="none" stroke="${halo}" stroke-width="${G.halo.stroke}"/>` +
    `<path transform="translate(${G.a.dx} ${G.a.dy}) scale(${G.a.scale})" fill="${text}" d="${G.a.d}"/></g>`;
}

function markSvg({ size = 1024, bg, G = M, ...rest }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img"><title>Anthony</title>` +
    (bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : '') + markGroup(G, { size, ...rest }) + '</svg>';
}

/** A wide image (splash, share image, store banner): the wordmark centred on the brand colour. */
function bannerSvg(width, height, logoWidth) {
  const s = logoWidth / W.width;
  const inner = wordmarkSvg({ text: ROLE.mark, halo: ROLE.halo }).replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/<title>.*?<\/title>/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${ROLE.background}"/>` +
    `<g transform="translate(${n((width - W.width * s) / 2)} ${n((height - W.height * s) / 2)}) scale(${n(s)})">${inner}</g></svg>`;
}

const png = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();

/** favicon.ico holding PNG images (16, 32, 48), which every current browser reads. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e); header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8); header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((x) => x.data)]);
}

// --- Masters -----------------------------------------------------------------------------------
const masters = {
  primary: wordmarkSvg({ text: ROLE.mark, halo: ROLE.halo }),
  light: wordmarkSvg({ text: ROLE.ink, halo: ROLE.haloOnLight }),
  onecolour: wordmarkSvg({ text: ROLE.ink, halo: ROLE.ink }),
  // The app icon: the A is about 60% of the tile's height (M's A is 600 units tall); A + halo centred.
  icon: markSvg({ bg: ROLE.background, fraction: ICON_A * (M.height / 600), text: ROLE.mark, halo: ROLE.halo }),
  foreground: markSvg({ circle: 0.62, text: ROLE.mark, halo: ROLE.halo }),
  monochrome: markSvg({ circle: 0.62, text: ROLE.ink, halo: ROLE.ink }),
};
const written = [
  out('assets/brand/anthony-logo-primary.svg', masters.primary),
  out('assets/brand/anthony-logo-light.svg', masters.light),
  out('assets/brand/anthony-logo-onecolour.svg', masters.onecolour),
  out('assets/brand/anthony-icon.svg', masters.icon),
  out('assets/brand/anthony-icon-foreground.svg', masters.foreground),
  out('assets/brand/anthony-icon-monochrome.svg', masters.monochrome),
];

// Small sizes (favicons, notification icon) use the thicker halo.
const smallIcon = markSvg({ bg: ROLE.background, G: MS, fraction: 0.78, text: ROLE.mark, halo: ROLE.halo });
const smallSilhouette = markSvg({ G: MS, fraction: 0.82, text: '#FFFFFF', halo: '#FFFFFF' }); // white-on-transparent, as Android requires

// --- Mobile app ---------------------------------------------------------------------------------
const app = 'apps/mobile/assets';
written.push(
  out(`${app}/icon.png`, png(masters.icon, 1024)), // full-bleed square, opaque; the OS rounds the corners
  // Android adaptive icon: mark inside the central safe zone (66%); background from adaptiveIcon.backgroundColor.
  out(`${app}/android-icon-foreground.png`, png(masters.foreground, 1024)),
  out(`${app}/android-icon-monochrome.png`, png(markSvg({ circle: 0.62, text: '#FFFFFF', halo: '#FFFFFF' }), 1024)),
  out(`${app}/notification-icon.png`, png(smallSilhouette, 96)),
  // Splash: the wordmark (transparent) on the brand colour set in app.json.
  out(`${app}/splash-icon.png`, png(masters.primary, 1200)),
  out(`${app}/favicon.png`, png(smallIcon, 48)),
);

// --- Web app (apps/mobile/public) and admin site (apps/admin/public) ------------------------------
const favicon = ico([16, 32, 48].map((size) => ({ size, data: png(smallIcon, size) })));
for (const site of ['apps/mobile/public', 'apps/admin/public']) {
  written.push(
    out(`${site}/favicon.ico`, favicon),
    out(`${site}/favicon.svg`, smallIcon),
    out(`${site}/apple-touch-icon.png`, png(masters.icon, 180)),
  );
}
written.push(
  out('apps/mobile/public/icon-192.png', png(masters.icon, 192)),
  out('apps/mobile/public/icon-512.png', png(masters.icon, 512)),
  // Maskable: the mark inside the 80% safe circle, on the brand colour.
  out('apps/mobile/public/icon-maskable-512.png', png(markSvg({ bg: ROLE.background, circle: 0.72, text: ROLE.mark, halo: ROLE.halo }), 512)),
  out('apps/mobile/public/og-image.png', png(bannerSvg(1200, 630, 560), 1200)),
  out('apps/admin/public/brand/anthony-logo-light.svg', masters.light),
  out('apps/admin/public/brand/anthony-logo-primary.svg', masters.primary),
  out('apps/admin/public/brand/anthony-icon.svg', masters.icon),
  // For emails: a hosted PNG (many email clients block SVG), drawn at 2x for sharp screens.
  out('apps/admin/public/brand/anthony-logo-email.png', png(masters.light, 480)),
);

// --- Store images --------------------------------------------------------------------------------
written.push(
  out('assets/store/play-icon-512.png', png(masters.icon, 512)),
  out('assets/store/play-feature-graphic-1024x500.png', png(bannerSvg(1024, 500, 520), 1024)),
  out('assets/store/app-store-icon-1024.png', png(masters.icon, 1024)),
);

// --- app.json: brand colours come from the tokens too ---------------------------------------------
const appJsonPath = join(ROOT, 'apps/mobile/app.json');
const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8'));
const adaptive = appJson.expo.android.adaptiveIcon;
adaptive.backgroundColor = ROLE.background;
delete adaptive.backgroundImage; // the background is the brand colour alone
const splash = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen')[1];
Object.assign(splash, {
  image: './assets/splash-icon.png', imageWidth: 240, resizeMode: 'contain', backgroundColor: ROLE.background,
  dark: { image: './assets/splash-icon.png', backgroundColor: ROLE.background },
});
written.push(out('apps/mobile/app.json', `${JSON.stringify(appJson, null, 2)}\n`));

// The web app's manifest: page colour while it opens, brand colour for the browser's toolbar.
const manifestPath = join(ROOT, 'apps/mobile/public/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
Object.assign(manifest, { background_color: light.background, theme_color: ROLE.background });
written.push(out('apps/mobile/public/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`));

// --- Outlines for the in-app <AnthonyLogo> (shapes only; colours come from the theme) ------------
written.push(out('apps/mobile/src/components/brand/logo-geometry.ts', `// Generated by scripts/build-brand-assets.mjs (npm run brand). Do not edit by hand.
// Shapes only: <AnthonyLogo> colours them from the theme.
export const WORDMARK = ${JSON.stringify(W)} as const;
export const MARK = ${JSON.stringify(M)} as const;
`));

console.log(`${written.length} files written:\n  ${written.join('\n  ')}`);
