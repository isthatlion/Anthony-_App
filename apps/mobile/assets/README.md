# App icon and splash

Built by `npm run brand` (scripts/build-brand-assets.mjs) from the masters in `/assets/brand`,
in the theme's colours. Don't edit these PNGs by hand: change the script or the tokens and
rebuild. See CLAUDE.md, "Logo & brand assets".

| File | Used for | Size |
|---|---|---|
| `icon.png` | iOS/Android icon (Expo makes every size from it) | 1024, opaque, square corners (the OS rounds them) |
| `android-icon-foreground.png` | Android adaptive icon: the star and ring inside the central safe zone; background is `adaptiveIcon.backgroundColor` | 1024, transparent |
| `android-icon-monochrome.png` | Android 13+ themed icon | 1024, transparent |
| `notification-icon.png` | Android notification icon (white silhouette), for when notifications are added | 96, transparent |
| `splash-icon.png` | Splash screen (stacked lockup on the brand colour, light and dark) | 1200 wide, transparent |
| `favicon.png` | Web (`web.favicon`) | 48 |

Icons only change in a real build. Expo Go always shows its own icon.
