// Checks every colour pair in src/lib/palette.ts against WCAG AA, in light and dark mode.
// Run: npm run contrast (exits 1 on any failure).
import { CONTRAST_PAIRS, dark, light } from '../src/lib/palette.ts';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

let failures = 0;
for (const [mode, colors] of [['light', light], ['dark', dark]] as const) {
  console.log(`\n${mode}`);
  for (const p of CONTRAST_PAIRS) {
    const r = ratio(colors[p.fg], colors[p.bg]);
    const ok = r >= p.min;
    if (!ok) failures++;
    console.log(`  ${ok ? 'pass' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1 (needs ${p.min})  ${p.fg} on ${p.bg}  · ${p.use}`);
  }
  console.log(`  info  ${ratio(colors.highlight, colors.background).toFixed(2)}:1  highlight on background (decoration only, not checked)`);
}
console.log(failures ? `\n${failures} failing pair(s)` : '\nAll pairs pass WCAG AA.');
process.exit(failures ? 1 : 0);
