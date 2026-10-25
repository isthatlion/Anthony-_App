# Anthony: notes for Claude

## Logo & brand assets

Every logo file is generated from the app's theme by one script. Never edit an exported image by hand,
and never hard-code a logo colour in a component.

**Regenerate everything:** `npm run brand` (runs `scripts/build-brand-assets.mjs`). Run it after
changing a colour in `apps/mobile/src/lib/palette.ts` or the logo geometry in the script. The output is
the same every run, so `git diff` shows only real changes. All lettering is converted to outlines,
so no SVG holds live text.

### Design (v3)

A compass star in a ring; the star's north point is gold. The name ANTHONY sits beside the mark
(horizontal lockup) or under it (stacked lockup). The geometry follows the designer's v3 pack:
the script holds the star's corners and every layout's proportions.

### Colour roles → theme tokens (`apps/mobile/src/lib/palette.ts`)

| Logo role | Token | Value |
|---|---|---|
| Background (icon tile, splash, adaptive icon, store art) | `light.primary` | #11255A navy |
| Star and name on navy or black | `light.onPrimary` | #FFFFFF |
| Ring and north point on dark surfaces | `dark.gold` | #D4B044 (7.0:1 on navy) |
| Star and name on light surfaces | `light.primary` | #11255A |
| Ring and north point on light surfaces | `goldOnLight` | #8A6D25 (4.9:1 on white) |
| One-colour logo | `light.primary` | all navy, no gold |

Gold is decoration only, never text. The contrast of each pair is checked by
`npx tsx scripts/contrast.ts` in `apps/mobile` (the "logo" section).

### Font

The name is Atkinson Hyperlegible Bold (the app's text font), in capitals, spaced so it is 10 times
as wide as it is tall. The designer's pack used Poppins as a stand-in; these files replace it.

### Masters (`assets/brand/`, the designer's file names)

| File | Use |
|---|---|
| `anthony-icon.svg` | Launcher/home-screen icon: the mark on navy, no text |
| `anthony-icon-foreground.svg` | Android adaptive foreground (transparent) |
| `anthony-icon-monochrome.svg` | Android themed icon |
| `anthony-icon-with-name.svg` | Mark above the name on navy: splash art, store listings, website. Never the launcher icon |
| `anthony-mark-{dark,light,onecolour}.svg` | The mark alone, transparent |
| `anthony-lockup-horizontal-{dark,on-navy,light,onecolour}.svg` | Mark beside the name: headers, nav, email |
| `anthony-lockup-stacked-{dark,on-navy,light,onecolour}.svg` | Mark above the name: splash, store and social images, sign-in pages |

"dark" means for dark backgrounds (transparent); "on-navy" has the navy background built in.

### Where the exports are used

- **App:** `<AnthonyLogo variant="auto|primary|light|icon" layout="horizontal|stacked" size />`
  (`apps/mobile/src/components/brand/AnthonyLogo.tsx`) draws the logo from the generated
  `logo-geometry.ts` in theme colours.
  - `auto` picks light or dark to match the theme. In-app logos are cropped to the ink, so they line up with nearby text.
  - Stacked on the welcome screen, horizontal on the first-run location screen, the icon on About (with the version).
  - Do not put it in every header.
- **App icons and splash:** the icons, adaptive and notification images in `apps/mobile/assets/`.
  The splash is the stacked lockup on navy. `app.json` gets its brand colours from the script.
- **Web app (`apps/mobile/public/`):**
  - favicon.ico (16/32/48) and favicon.svg;
  - apple-touch-icon (180);
  - PWA icons 192/512 and maskable 512;
  - `og-image.png` (1200×630, the horizontal lockup on navy, used by the og/twitter tags in `index.html`);
  - the manifest colours, written by the script.
- **Admin (`apps/admin/public/`):**
  - favicons and `brand/*.svg` (lockups cropped to the ink), used by `components/Logo.tsx`: horizontal in the topbar (the icon alone on narrow screens), stacked on the sign-in pages;
  - `brand/anthony-logo-email.png`, the hosted light horizontal lockup for emails (use alt "Anthony").
- **Store art (`assets/store/`):** Play icon 512, Play feature graphic 1024×500, App Store icon 1024.

### Rules

- **No text under the app icon.** The launcher icon is the mark only; the OS shows the name.
- **Safe zones:**
  - App icon: the ring (with its stroke) spans 73% of the tile, clear of iOS's rounded corners.
  - Android adaptive foreground and monochrome: the ring spans 64.5%, inside the 66% safe zone.
  - Maskable PWA icon: 73%, inside the 80% safe circle.
  - The icon PNGs are opaque squares with no rounded corners; the OS rounds them.
- **Small sizes** (favicons, notification icon) use a bigger mark, a heavier ring and a wider star so it reads at 16–32 px.
- **Notification icon** is a white silhouette on transparent; its accent colour is the ring's gold.
- The name is "Anthony". No taglines or disclaimers in the logo files.
