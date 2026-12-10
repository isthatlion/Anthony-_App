import type { ActivityKind } from '@parish/shared/community';
import { GROUP_SYMBOLS, SYMBOL_STROKE } from '@parish/shared/group-symbols';

/** A group type's standard symbol, as the app draws it (packages/shared/src/group-symbols.ts). */
export function GroupSymbol({ kind, size = 24 }: { kind: ActivityKind; size?: number }) {
  const symbol = GROUP_SYMBOLS[kind] ?? GROUP_SYMBOLS.other;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={SYMBOL_STROKE}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {symbol.paths.map((d, i) => <path key={i} d={d} />)}
      {symbol.filled?.map((d, i) => <path key={`f${i}`} d={d} fill="currentColor" stroke="none" />)}
    </svg>
  );
}

/** The round badge the app shows for a group with no logo of its own. */
export function GroupBadge({ kind, size = 44 }: { kind: ActivityKind; size?: number }) {
  return (
    <span className="group-badge" style={{ width: size, height: size }}>
      <GroupSymbol kind={kind} size={Math.round(size * 0.55)} />
    </span>
  );
}
