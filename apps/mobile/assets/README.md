# App icon and splash

Everything here is a **placeholder** (a lily-shaped map pin, antique gold on near-black) until a designer delivers the final logo.

| File | Used for | Size |
|---|---|---|
| `brand/mark.svg` | Source of every image below | vector |
| `icon.png` | iOS icon (Expo makes every iOS size from this at build time) | 1024, opaque |
| `android-icon-foreground.png` | Android adaptive icon, mark only (inside the central safe zone) | 512, transparent |
| `android-icon-background.png` | Android adaptive icon background (near-black) | 512 |
| `android-icon-monochrome.png` | Android 13+ themed icon (silhouette) | 432, transparent |
| `splash-icon.png` / `splash-icon-dark.png` | Splash screen, light / dark | 1024, transparent |
| `favicon.png` | Web | 48 |

These paths are set in `app.json` (`icon`, `android.adaptiveIcon`, the `expo-splash-screen` plugin, `web.favicon`).

## Replacing the logo

1. Put the designer's mark in `brand/mark.svg` (square 1024 viewBox, transparent background, drawn in the single colour `#6B4A2E`, which the script swaps for each image's colour).
2. Regenerate the PNGs:
   ```bash
   npm i --no-save sharp && node scripts/make-icons.cjs
   ```
   Or drop in the designer's PNGs directly, keeping the file names and sizes above.
3. Icons only change in a real build. Expo Go always shows its own icon.
