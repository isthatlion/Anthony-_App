import Svg, { Ellipse, Path, Rect } from 'react-native-svg';
import { dark, light } from '@/lib/palette';
import { useSettings } from '@/lib/settings';
import { MARK, WORDMARK } from './logo-geometry';

/**
 * Anthony's logo, drawn from the generated outlines (logo-geometry.ts, `npm run brand`) in the
 * theme's colours. See CLAUDE.md, "Logo & brand assets".
 *  - "primary": light lettering and gold halo, for dark backgrounds
 *  - "light": navy wordmark with the deeper gold halo, for light backgrounds
 *  - "icon": the app icon (the A and halo on the navy tile), with rounded corners
 *  - "auto" (default): "light" in light mode, "primary" in dark mode
 * `size` is the width of the wordmark, or the width and height of the icon.
 */
export function AnthonyLogo({ variant = 'auto', size = 200 }: { variant?: 'auto' | 'primary' | 'light' | 'icon'; size?: number }) {
  const { scheme } = useSettings();
  const v = variant === 'auto' ? (scheme === 'dark' ? 'primary' : 'light') : variant;

  if (v === 'icon') {
    // Same layout as the app icon: the A is 56% of the tile's height, the A + halo centred.
    const scale = (0.56 * 1024) / 600;
    const tx = (1024 - MARK.width * scale) / 2;
    const ty = (1024 - MARK.height * scale) / 2;
    return (
      <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityRole="image" accessibilityLabel="Anthony">
        <Rect width={1024} height={1024} rx={229} fill={light.primary} />
        <Ellipse
          cx={tx + MARK.halo.cx * scale} cy={ty + MARK.halo.cy * scale} rx={MARK.halo.rx * scale} ry={MARK.halo.ry * scale}
          fill="none" stroke={dark.gold} strokeWidth={MARK.halo.stroke * scale}
        />
        <Path
          d={MARK.a.d} fill={light.onPrimary}
          transform={`translate(${tx + MARK.a.dx * scale} ${ty + MARK.a.dy * scale}) scale(${MARK.a.scale * scale})`}
        />
      </Svg>
    );
  }

  const onDark = v === 'primary';
  return (
    <Svg
      width={size} height={(size * WORDMARK.height) / WORDMARK.width} viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`}
      accessibilityRole="image" accessibilityLabel="Anthony"
    >
      <Ellipse
        cx={WORDMARK.halo.cx} cy={WORDMARK.halo.cy} rx={WORDMARK.halo.rx} ry={WORDMARK.halo.ry}
        fill="none" stroke={onDark ? dark.gold : light.goldOnLight} strokeWidth={WORDMARK.halo.stroke}
      />
      <Path d={WORDMARK.word.d} fill={onDark ? light.onPrimary : light.primary} transform={`translate(${WORDMARK.word.dx} ${WORDMARK.word.dy})`} />
    </Svg>
  );
}
