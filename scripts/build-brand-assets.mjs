// Builds every Anthony logo file from one place: colours from the app's theme tokens
// (apps/mobile/src/lib/palette.ts), the name in the app's own font converted to outlines
// (no live text, so nothing depends on installed fonts), and the approved v3 geometry
// (a compass star in a ring, the north point in gold).
//
//   npm run brand
//
// Writes: assets/brand/*.svg (masters), the app's icon/splash/Android images, the web app's and
// admin site's favicons and touch icons, store images (assets/store/), the social share
// image, and the shape data the in-app <AnthonyLogo> component draws. See CLAUDE.md,
// "Logo & brand assets".
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// Colour roles → theme tokens. Gold is the logo's only accent, and never text.
const ROLE = {
  background: light.primary, // navy: the brand surface (icon tile, splash, share image)
  mark: light.onPrimary, // star and name on navy or black (the theme's text-on-navy)
  accent: dark.gold, // ring and north point on dark surfaces
  ink: light.primary, // star and name on light surfaces, and the one-colour logo
  accentOnLight: light.goldOnLight, // deeper gold that keeps 3:1 on white and the light page
};
/** Colour sets: for dark surfaces (black or navy), for light surfaces, and one colour. */
const ON_DARK = { star: ROLE.mark, ring: ROLE.accent, north: ROLE.accent, name: ROLE.mark };
const ON_LIGHT = { star: ROLE.ink, ring: ROLE.accentOnLight, north: ROLE.accentOnLight, name: ROLE.ink };
const ONE = (c) => ({ star: c, ring: c, north: null, name: c });

// The name is set in the app's text font, Atkinson Hyperlegible Bold.
const fontFile = (pkg, name) => join(ROOT, 'node_modules/@expo-google-fonts', pkg, name.replace(/^[^_]+_/, ''), `${name}.ttf`);
const SANS = opentype.parse(readFileSync(fontFile('atkinson-hyperlegible', 'AtkinsonHyperlegible_700Bold')).buffer);

const n = (x) => Number(x.toFixed(2));

// --- The star ------------------------------------------------------------------------------------
// From the approved mark, as fractions of the ring's radius: the four long points reach 0.774,
// the diagonal points 0.282 on each axis, and the waist between them sits at (0.063, 0.154).
const TIP = 0.774, DIAG = 0.28195, A = 0.06305, B = 0.1537;
/** The star's 16 corners, clockwise from north, for a ring of radius 1 at 0,0. */
const STAR = [
  [0, -TIP], [A, -B], [DIAG, -DIAG], [B, -A], [TIP, 0], [B, A], [DIAG, DIAG], [A, B],
  [0, TIP], [-A, B], [-DIAG, DIAG], [-B, A], [-TIP, 0], [-B, -A], [-DIAG, -DIAG], [-A, -B],
];
/** The gold north point: the tip, its two waist corners and the centre. */
const NORTH = [[0, -TIP], [A, -B], [0, 0], [-A, -B]];

const points = (list, cx, cy, r) => list.map(([x, y]) => `${n(cx + x * r)},${n(cy + y * r)}`).join(' ');
/** The star with its waist corners pushed out by `k`: sturdier points that survive at 16–32 px. */
const widen = (list, k) => list.map(([x, y]) => (Math.abs(x) === TIP || Math.abs(y) === TIP || Math.abs(x) === DIAG ? [x, y] : [x * k, y * k]));

/** Ring, star and north point, centred on cx,cy. `bold` widens the star for small sizes. */
function markShapes({ cx, cy, r, stroke, bold = 1 }, c) {
  return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="${c.ring}" stroke-width="${n(stroke)}"/>` +
    `<polygon points="${points(widen(STAR, bold), cx, cy, r)}" fill="${c.star}"/>` +
    (c.north ? `<polygon points="${points(widen(NORTH, bold), cx, cy, r)}" fill="${c.north}"/>` : '');
}

// --- The name ------------------------------------------------------------------------------------
const CAP = (() => { const b = SANS.getPath('H', 0, 0, 1000).getBoundingBox(); return (b.y2 - b.y1) / 1000; })();

/**
 * "ANTHONY" in capitals `capH` tall, spaced so its ink is `width` wide (the approved design's
 * proportions), with its left ink edge at x and baseline at y. Returns the outline path data.
 */
function name({ capH, width, x, y }) {
  const size = capH / CAP;
  const set = (tracking, x0) => {
    let pen = x0;
    const glyphs = SANS.stringToGlyphs('ANTHONY');
    const box = { x1: Infinity, x2: -Infinity };
    const d = glyphs.map((g, i) => {
      const p = g.getPath(pen, y, size);
      const b = p.getBoundingBox();
      box.x1 = Math.min(box.x1, b.x1); box.x2 = Math.max(box.x2, b.x2);
      // Spacing goes between letters only, so there's no trailing space to throw off centring.
      pen += (g.advanceWidth / SANS.unitsPerEm) * size + (i < glyphs.length - 1 ? tracking : 0);
      return p.toPathData(2);
    }).join('');
    return { d, box };
  };
  const plain = set(0, 0);
  const tracking = (width - (plain.box.x2 - plain.box.x1)) / 6;
  const first = set(tracking, 0);
  return set(tracking, x - first.box.x1).d;
}

// --- Layouts (the approved v3 proportions) ------------------------------------------------------
// The name is 70.2 units tall and 10.03 times as wide in every lockup.
const NAME_H = 70.2, NAME_W = 10.03 * 70.2;

/** Star beside the name: app header, website nav, email header. */
function horizontalLayout() {
  const r = 62, stroke = 7, pad = 50, gap = 48;
  const cy = pad + r + stroke / 2;
  const nameX = pad + 2 * (r + stroke / 2) + gap;
  return {
    width: n(nameX + NAME_W + pad), height: n(2 * cy), pad,
    ring: { cx: n(pad + r + stroke / 2), cy: n(cy), r, stroke },
    name: name({ capH: NAME_H, width: NAME_W, x: nameX, y: cy + NAME_H / 2 }),
  };
}

/** Star above the name: splash, store graphics, social images, sign-in pages. */
function stackedLayout() {
  const r = 84, stroke = 8, pad = 60, gap = 44;
  const width = Math.max(NAME_W, 2 * r + stroke) + 2 * pad;
  const cy = pad + r + stroke / 2;
  const baseline = cy + r + stroke / 2 + gap + NAME_H;
  return {
    width: n(width), height: n(baseline + pad), pad,
    ring: { cx: n(width / 2), cy: n(cy), r, stroke },
    name: name({ capH: NAME_H, width: NAME_W, x: (width - NAME_W) / 2, y: baseline }),
  };
}

const H = horizontalLayout();
const S = stackedLayout();

function lockupSvg(L, c, bg) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="img"><title>Anthony</title>` +
    (bg ? `<rect width="${L.width}" height="${L.height}" fill="${bg}"/>` : '') +
    markShapes(L.ring, c) + `<path fill="${c.name}" d="${L.name}"/></svg>`;
}

/** The star and ring alone in a square of `size`; `r` and `stroke` as shares of the size. */
function markSvg({ size = 1024, r, stroke, bold, c, bg }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img"><title>Anthony</title>` +
    (bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : '') +
    markShapes({ cx: size / 2, cy: size / 2, r: r * size, stroke: stroke * size, bold }, c) + '</svg>';
}

// Ring sizes, as shares of the square (from the approved files, 1024 units across).
const ICON = { r: 360 / 1024, stroke: 30 / 1024 }; // launcher icon: ring + stroke span 73%, clear of iOS's corners
const ADAPTIVE = { r: 315 / 1024, stroke: 30 / 1024 }; // Android foreground: 64.5%, inside the 66% safe zone
const MARK = { r: 200 / 500, stroke: 12 / 500 }; // the mark on its own
// Favicons and the notification icon: a bigger mark and a heavier ring, so both survive at 16–32 px.
const SMALL = { r: 400 / 1024, stroke: 64 / 1024, bold: 1.7 };

/** Star above the name on a navy square: splash art, store listings, the website. Not the launcher icon. */
function iconWithNameSvg() {
  const size = 1024, cy = 410, r = 225, stroke = 22, capH = 69.8, width = 700;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img"><title>Anthony</title>` +
    `<rect width="${size}" height="${size}" fill="${ROLE.background}"/>` + markShapes({ cx: size / 2, cy, r, stroke }, ON_DARK) +
    `<path fill="${ON_DARK.name}" d="${name({ capH, width, x: (size - width) / 2, y: cy + r + stroke / 2 + 72 + capH })}"/></svg>`;
}

/** A wide image (share image, store banner): the horizontal lockup centred on navy. */
function bannerSvg(width, height, logoWidth) {
  const s = logoWidth / H.width;
  const inner = lockupSvg(H, ON_DARK).replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/<title>.*?<\/title>/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${ROLE.background}"/>` +
    `<g transform="translate(${n((width - H.width * s) / 2)} ${n((height - H.height * s) / 2)}) scale(${n(s)})">${inner}</g></svg>`;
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

// --- Masters (the designer's file names) --------------------------------------------------------
const masters = {
  'anthony-icon': markSvg({ ...ICON, c: ON_DARK, bg: ROLE.background }),
  'anthony-icon-foreground': markSvg({ ...ADAPTIVE, c: ON_DARK }),
  'anthony-icon-monochrome': markSvg({ ...ADAPTIVE, c: ONE(ROLE.ink) }),
  'anthony-icon-with-name': iconWithNameSvg(),
  'anthony-mark-dark': markSvg({ size: 500, ...MARK, c: ON_DARK }),
  'anthony-mark-light': markSvg({ size: 500, ...MARK, c: ON_LIGHT }),
  'anthony-mark-onecolour': markSvg({ size: 500, ...MARK, c: ONE(ROLE.ink) }),
};
for (const [kind, L] of [['horizontal', H], ['stacked', S]]) {
  masters[`anthony-lockup-${kind}-dark`] = lockupSvg(L, ON_DARK);
  masters[`anthony-lockup-${kind}-on-navy`] = lockupSvg(L, ON_DARK, ROLE.background);
  masters[`anthony-lockup-${kind}-light`] = lockupSvg(L, ON_LIGHT);
  masters[`anthony-lockup-${kind}-onecolour`] = lockupSvg(L, ONE(ROLE.ink));
}
// The whole folder is generated: clear out files from earlier designs.
rmSync(join(ROOT, 'assets/brand'), { recursive: true, force: true });
rmSync(join(ROOT, 'apps/admin/public/brand'), { recursive: true, force: true });
const written = Object.entries(masters).map(([file, svg]) => out(`assets/brand/${file}.svg`, svg));

const smallIcon = markSvg({ ...SMALL, c: ON_DARK, bg: ROLE.background });
const white = ONE('#FFFFFF'); // Android draws monochrome and notification icons from the alpha only

// --- Mobile app ---------------------------------------------------------------------------------
const app = 'apps/mobile/assets';
written.push(
  out(`${app}/icon.png`, png(masters['anthony-icon'], 1024)), // full-bleed square, opaque; the OS rounds the corners
  // Android adaptive icon: the mark inside the central safe zone; background from adaptiveIcon.backgroundColor.
  out(`${app}/android-icon-foreground.png`, png(masters['anthony-icon-foreground'], 1024)),
  out(`${app}/android-icon-monochrome.png`, png(markSvg({ ...ADAPTIVE, c: white }), 1024)),
  out(`${app}/notification-icon.png`, png(markSvg({ size: 96, r: 0.44, stroke: 0.075, bold: 1.5, c: white }), 96)),
  // Splash: the stacked lockup (transparent) on the brand colour set in app.json.
  out(`${app}/splash-icon.png`, png(masters['anthony-lockup-stacked-dark'], 1200)),
  out(`${app}/favicon.png`, png(smallIcon, 48)),
);

// --- Web app (apps/mobile/public) and admin site (apps/admin/public) ------------------------------
const favicon = ico([16, 32, 48].map((size) => ({ size, data: png(smallIcon, size) })));
for (const site of ['apps/mobile/public', 'apps/admin/public']) {
  written.push(
    out(`${site}/favicon.ico`, favicon),
    out(`${site}/favicon.svg`, smallIcon),
    out(`${site}/apple-touch-icon.png`, png(masters['anthony-icon'], 180)),
  );
}
written.push(
  out('apps/mobile/public/icon-192.png', png(masters['anthony-icon'], 192)),
  out('apps/mobile/public/icon-512.png', png(masters['anthony-icon'], 512)),
  // Maskable: the ring spans 73%, inside the 80% safe circle.
  out('apps/mobile/public/icon-maskable-512.png', png(masters['anthony-icon'], 512)),
  out('apps/mobile/public/og-image.png', png(bannerSvg(1200, 630, 820), 1200)),
);
/** A lockup cropped to its ink (no padding), so it lines up with the page around it. */
function cropped(svg, L) {
  const w = n(L.width - 2 * L.pad), h = n(L.height - 2 * L.pad);
  return svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${L.pad} ${L.pad} ${w} ${h}" width="${w}" height="${h}"`);
}
written.push(out('apps/admin/public/brand/anthony-icon.svg', masters['anthony-icon']));
for (const [kind, L] of [['horizontal', H], ['stacked', S]]) {
  for (const c of ['light', 'dark']) {
    const file = `anthony-lockup-${kind}-${c}`;
    written.push(out(`apps/admin/public/brand/${file}.svg`, cropped(masters[file], L)));
  }
}
// For emails: a hosted PNG (many email clients block SVG), drawn at 2x for sharp screens.
written.push(out('apps/admin/public/brand/anthony-logo-email.png', png(masters['anthony-lockup-horizontal-light'], 480)));

// --- Store images --------------------------------------------------------------------------------
written.push(
  out('assets/store/play-icon-512.png', png(masters['anthony-icon'], 512)),
  out('assets/store/play-feature-graphic-1024x500.png', png(bannerSvg(1024, 500, 720), 1024)),
  out('assets/store/app-store-icon-1024.png', png(masters['anthony-icon'], 1024)),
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

// --- Shapes for the in-app <AnthonyLogo> (colours come from the theme) ---------------------------
written.push(out('apps/mobile/src/components/brand/logo-geometry.ts', `// Generated by scripts/build-brand-assets.mjs (npm run brand). Do not edit by hand.
// Shapes only: <AnthonyLogo> colours them from the theme. STAR and NORTH are for a ring of radius 1.
export const STAR = ${JSON.stringify(STAR)} as const;
export const NORTH = ${JSON.stringify(NORTH)} as const;
/** The launcher icon's ring, as shares of the tile. */
export const ICON = ${JSON.stringify(ICON)} as const;
export const HORIZONTAL = ${JSON.stringify(H)} as const;
export const STACKED = ${JSON.stringify(S)} as const;
`));

console.log(`${written.length} files written:\n  ${written.join('\n  ')}`);
