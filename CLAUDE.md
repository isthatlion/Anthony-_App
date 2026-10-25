# Anthony: notes for Claude

## Logo & brand assets

Every logo file is generated from the app's theme by one script. Never edit an exported image by hand,
and never hard-code a logo colour in a component.

**Regenerate everything:** `npm run brand` (runs `scripts/build-brand-assets.mjs`). Run it after
changing a colour in `apps/mobile/src/lib/palette.ts` or the logo geometry in the script. The output is
the same every run, so `git diff` shows only real changes. All lettering is converted to outlines,
so no SVG holds live text.

### Colour roles → theme tokens (`apps/mobile/src/lib/palette.ts`)

| Logo role | Token | Value |
|---|---|---|
| Background (icon tile, splash, adaptive icon, store art) | `light.primary` | #11255A navy |
| Lettering on the background | `light.onPrimary` | #FFFFFF (no cream token exists; white is used) |
| Halo on dark backgrounds | `dark.gold` | #D4B044 (7.0:1 on navy) |
| Lettering on light backgrounds | `light.primary` | #11255A |
| Halo on light backgrounds | `goldOnLight` | #8A6D25 (added for the logo; 4.9:1 on white) |
| One-colour logo | `light.primary` | all navy |

The contrast of each pair is checked by `npx tsx scripts/contrast.ts` in `apps/mobile` (the "logo" section).

### Fonts

The A in the icon is Merriweather Bold, and the wordmark is Atkinson Hyperlegible Bold with wide
letter-spacing. Both are the app's own fonts, read from `node_modules/@expo-google-fonts`.

### Masters (`assets/brand/`)

| File | Use |
|---|---|
| `anthony-logo-primary.svg` | Wordmark for dark backgrounds |
| `anthony-logo-light.svg` | Wordmark for light backgrounds |
| `anthony-logo-onecolour.svg` | One-colour wordmark (print, stamps) |
| `anthony-icon.svg` | App icon: the A and halo on the navy tile |
| `anthony-icon-foreground.svg` | Android adaptive foreground (transparent) |
| `anthony-icon-monochrome.svg` | Android themed (monochrome) icon |

### Where the exports are used

- **App:** `<AnthonyLogo variant="auto|primary|light|icon" size />`
  (`apps/mobile/src/components/brand/AnthonyLogo.tsx`) draws the logo from the generated
  `logo-geometry.ts` in theme colours.
  - `auto` picks light or dark to match the theme.
  - It is shown on the welcome screen, the first-run location screen and About (with the version).
  - Do not put it in every header.
- **App icons and splash:** the icons, adaptive and notification images in `apps/mobile/assets/`.
  `app.json` gets its brand colours from the script.
- **Web app (`apps/mobile/public/`):**
  - favicon.ico (16/32/48) and favicon.svg;
  - apple-touch-icon (180);
  - PWA icons 192/512 and maskable 512;
  - `og-image.png` (1200×630, used by the og/twitter tags in `index.html`);
  - the manifest colours, written by the script.
- **Admin (`apps/admin/public/`):**
  - favicons and `brand/*.svg`, used by `components/Logo.tsx` in the topbar (icon only on narrow screens) and on the sign-in pages;
  - `brand/anthony-logo-email.png`, the hosted light logo for emails (use alt "Anthony").
- **Store art (`assets/store/`):** Play icon 512, Play feature graphic 1024×500, App Store icon 1024.

### Rules

- **No text under the app icon.** The icon is the A and halo only. The name comes from the OS label.
- **Safe zones:**
  - App icon: the A is 56% of the tile's height, with the A and halo centred, so iOS's rounded mask never touches it.
  - Android adaptive foreground and monochrome: the mark sits inside a circle 62% of the canvas, within the 66% safe zone.
  - Maskable PWA icon: the circle is 72%, within the 80% safe zone.
  - The icon PNGs are opaque squares with no rounded corners; the OS rounds them.
- **Small sizes** (favicons, notification icon) use a thicker halo so it survives at 16–32 px.
- **Notification icon** is a white silhouette on transparent; its accent colour is the halo gold.
- The name is "Anthony". No taglines or disclaimers in the logo files.
