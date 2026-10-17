// Renders every app icon and splash PNG from assets/brand/mark.svg.
// sharp isn't a project dependency; run:  npm i --no-save sharp && node scripts/make-icons.cjs
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const assets = path.join(__dirname, '..', 'assets');
const svg = fs.readFileSync(path.join(assets, 'brand', 'mark.svg'), 'utf8');
// The SVG is drawn in this colour; each image below swaps it for its own.
const SOURCE = '#6B4A2E';
const WHITE = '#FFFFFF';
const NAVY = '#11255A';
const PALE_BLUE = '#D1EAF6';

/** The mark at `scale` of a 1024 canvas, in `fill`, over `bg` (or transparent). */
function compose({ scale, fill = WHITE, bg }) {
  const inner = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg[^>]*>|<\/svg>/g, '').replaceAll(SOURCE, fill);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}` +
      `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${inner}</g></svg>`,
  );
}

const out = [
  // iOS + default icon: white lily on navy, opaque.
  ['icon.png', 1024, { scale: 0.8, bg: NAVY }, NAVY],
  // Android adaptive icon: the mark must sit inside the central 66/108 safe zone.
  ['android-icon-foreground.png', 512, { scale: 0.56 }],
  ['android-icon-background.png', 512, { scale: 0, bg: NAVY }, NAVY],
  ['android-icon-monochrome.png', 432, { scale: 0.56, fill: '#000000' }],
  ['splash-icon.png', 1024, { scale: 0.95, fill: NAVY }],
  ['splash-icon-dark.png', 1024, { scale: 0.95, fill: PALE_BLUE }],
  ['favicon.png', 48, { scale: 0.9, bg: NAVY }, NAVY],
  // Web app (Safari "Add to Home Screen" and the manifest). iOS rounds the corners itself.
  ['../public/apple-touch-icon.png', 180, { scale: 0.8, bg: NAVY }, NAVY],
  ['../public/icon-192.png', 192, { scale: 0.7, bg: NAVY }, NAVY],
  ['../public/icon-512.png', 512, { scale: 0.7, bg: NAVY }, NAVY],
];

(async () => {
  for (const [name, size, opts, opaque] of out) {
    let img = sharp(compose(opts), { density: 300 }).resize(size, size);
    if (opaque) img = img.flatten({ background: opaque });
    await img.png().toFile(path.join(assets, name));
    console.log(`${name} ${size}x${size}`);
  }
})();
