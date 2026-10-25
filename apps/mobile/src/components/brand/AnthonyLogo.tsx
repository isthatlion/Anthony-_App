import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { dark, light } from '@/lib/palette';
import { useSettings } from '@/lib/settings';
import { HORIZONTAL, ICON, NORTH, STACKED, STAR } from './logo-geometry';

type Ring = { cx: number; cy: number; r: number; stroke: number };
const points = (list: readonly (readonly number[])[], { cx, cy, r }: Ring) => list.map(([x, y]) => `${cx + x! * r},${cy + y! * r}`).join(' ');

/** The ring, the star and its gold north point. */
function Mark({ ring, star, accent }: { ring: Ring; star: string; accent: string }) {
  return (
    <>
      <Circle cx={ring.cx} cy={ring.cy} r={ring.r} fill="none" stroke={accent} strokeWidth={ring.stroke} />
      <Polygon points={points(STAR, ring)} fill={star} />
      <Polygon points={points(NORTH, ring)} fill={accent} />
    </>
  );
}

/**
 * Anthony's logo, drawn from the generated shapes (logo-geometry.ts, `npm run brand`) in the
 * theme's colours. See CLAUDE.md, "Logo & brand assets".
 *  - "primary": white star and name with a gold ring, for dark backgrounds
 *  - "light": navy star and name with the deeper gold ring, for light backgrounds
 *  - "icon": the app icon (the star in its ring on the navy tile), with rounded corners
 *  - "auto" (default): "light" in light mode, "primary" in dark mode
 * `layout` puts the star beside the name ("horizontal") or above it ("stacked").
 * `size` is the width of the logo (without the master files' padding), or the width and height of the icon.
 */
export function AnthonyLogo({ variant = 'auto', layout = 'horizontal', size = 200 }: {
  variant?: 'auto' | 'primary' | 'light' | 'icon';
  layout?: 'horizontal' | 'stacked';
  size?: number;
}) {
  const { scheme } = useSettings();
  const v = variant === 'auto' ? (scheme === 'dark' ? 'primary' : 'light') : variant;

  if (v === 'icon') {
    const ring = { cx: 512, cy: 512, r: ICON.r * 1024, stroke: ICON.stroke * 1024 };
    return (
      <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityRole="image" accessibilityLabel="Anthony">
        <Rect width={1024} height={1024} rx={229} fill={light.primary} />
        <Mark ring={ring} star={light.onPrimary} accent={dark.gold} />
      </Svg>
    );
  }

  const L = layout === 'stacked' ? STACKED : HORIZONTAL;
  const onDark = v === 'primary';
  const ink = onDark ? light.onPrimary : light.primary;
  // Cropped to the ink, so the logo lines up with the text around it.
  const w = L.width - 2 * L.pad, h = L.height - 2 * L.pad;
  return (
    <Svg
      width={size} height={(size * h) / w} viewBox={`${L.pad} ${L.pad} ${w} ${h}`}
      accessibilityRole="image" accessibilityLabel="Anthony"
    >
      <Mark ring={L.ring} star={ink} accent={onDark ? dark.gold : light.goldOnLight} />
      <Path d={L.name} fill={ink} />
    </Svg>
  );
}
