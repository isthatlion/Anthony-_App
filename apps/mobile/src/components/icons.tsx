import type { ActivityKind } from '@parish/shared/community';
import { GROUP_SYMBOLS, SYMBOL_STROKE } from '@parish/shared/group-symbols';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

/**
 * Custom outline icons for things Ionicons doesn't have, drawn on a 24×24 grid with the
 * a similar weight to Ionicons' outline set so they sit naturally beside it.
 */
interface IconProps {
  size?: number;
  color: string;
}

const STROKE = 1.7;

function point(cx: number, cy: number, r: number, degrees: number) {
  const a = (degrees * Math.PI) / 180;
  return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
}

// Twelve rays around the Host, alternating long and short, with none where the stem joins.
const RAYS = Array.from({ length: 12 }, (_, i) => i)
  .filter((i) => i !== 3)
  .map((i) => `M${point(12, 9, 4.7, i * 30)}L${point(12, 9, i % 2 === 0 ? 7.2 : 6.2, i * 30)}`)
  .join('');

/** A monstrance, as at adoration: the Host in a sunburst, on a stem and base. */
export function MonstranceIcon({ size = 24, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={9} r={3.1} />
      <Path d={RAYS} />
      <Path d="M12 13.8V19.2M10.6 16.4h2.8" />
      <Path d="M8 21.5L10.2 19.2h3.6L16 21.5Z" />
    </Svg>
  );
}

// Ten beads (one decade) around the cord, then one bead and the cross.
const BEADS = Array.from({ length: 10 }, (_, i) => {
  const a = ((i * 36 - 72) * Math.PI) / 180;
  return { x: 12 + 6.2 * Math.cos(a), y: 8 + 5.8 * Math.sin(a) };
});

/** A rosary: a decade of beads on a loop, with a small cross below. */
export function RosaryIcon({ size = 24, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
      <Ellipse cx={12} cy={8} rx={6.2} ry={5.8} strokeWidth={1.1} />
      {BEADS.map((b, i) => (
        <Circle key={i} cx={b.x} cy={b.y} r={1.3} fill={color} stroke="none" />
      ))}
      <Path d="M12 13.8V16.2" strokeWidth={1.1} />
      <Circle cx={12} cy={15.6} r={1.3} fill={color} stroke="none" />
      <Path d="M12 17.2V23M9.9 19.2h4.2" />
    </Svg>
  );
}

/** A group type's standard symbol (shared with the admin site; see packages/shared/src/group-symbols.ts). */
export function GroupSymbolIcon({ kind, size = 24, color }: IconProps & { kind: ActivityKind }) {
  const symbol = GROUP_SYMBOLS[kind] ?? GROUP_SYMBOLS.other;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={SYMBOL_STROKE} strokeLinecap="round" strokeLinejoin="round">
      {symbol.paths.map((d, i) => <Path key={i} d={d} />)}
      {symbol.filled?.map((d, i) => <Path key={`f${i}`} d={d} fill={color} stroke="none" />)}
    </Svg>
  );
}
