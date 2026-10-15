import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { radius, space, TAP, type, useColors } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Button({
  label,
  icon,
  onPress,
  variant = 'primary',
  busy,
  disabled,
  accessibilityLabel,
  style,
  compact,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
  compact?: boolean;
}) {
  const c = useColors();
  const bg = variant === 'primary' ? c.accent : variant === 'secondary' ? c.accentSoft : 'transparent';
  const fg = variant === 'primary' ? c.onAccent : c.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, opacity: pressed ? 0.75 : disabled ? 0.5 : 1 },
        variant === 'quiet' && { paddingHorizontal: space.sm },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={compact ? 18 : 20} color={fg} />}
          <Text style={[type.body, { color: fg, fontWeight: '600' }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}${selected ? ', selected' : ''}`}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.accent : c.surface,
          borderColor: selected ? c.accent : c.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {icon && <Ionicons name={icon} size={16} color={selected ? c.onAccent : c.text} />}
      <Text style={[type.small, { color: selected ? c.onAccent : c.text, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.segmented, { backgroundColor: c.surfaceAlt }]} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[styles.segment, selected && { backgroundColor: c.surface, ...shadow }]}
          >
            {o.icon && <Ionicons name={o.icon} size={18} color={selected ? c.accent : c.muted} />}
            <Text style={[type.small, { color: selected ? c.text : c.muted, fontWeight: '600' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A card whose main content opens something (`onPress`), with optional `aside` (top-right)
 * and `footer` controls. Controls are siblings of the pressable area, never nested in it,
 * so screen readers can reach each button separately.
 */
export function Card({
  children,
  onPress,
  accessibilityLabel,
  aside,
  footer,
}: {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  aside?: ReactNode;
  footer?: ReactNode;
}) {
  const c = useColors();
  const content = onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Opens the parish page"
      style={({ pressed }) => [styles.cardContent, { opacity: pressed ? 0.7 : 1 }]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={styles.cardContent}>{children}</View>
  );
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      {aside ? (
        <View style={styles.cardRow}>
          {content}
          {aside}
        </View>
      ) : (
        content
      )}
      {footer}
    </View>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'now' | 'warning' | 'accent' }) {
  const c = useColors();
  const colors = {
    neutral: [c.surfaceAlt, c.muted],
    now: [c.nowBg, c.nowText],
    warning: [c.warningBg, c.warningText],
    accent: [c.accentSoft, c.accent],
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: colors[0] }]}>
      <Text style={[styles.pillText, { color: colors[1] }]}>{label}</Text>
    </View>
  );
}

export function Banner({ icon, text, tone = 'warning' }: { icon: IconName; text: string; tone?: 'warning' | 'info' }) {
  const c = useColors();
  const [bg, fg] = tone === 'warning' ? [c.warningBg, c.warningText] : [c.accentSoft, c.accent];
  return (
    <View style={[styles.banner, { backgroundColor: bg }]} accessibilityRole="alert">
      <Ionicons name={icon} size={20} color={fg} />
      <Text style={[type.small, { color: fg, flex: 1 }]}>{text}</Text>
    </View>
  );
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  color,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  color?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={26} color={color ?? c.accent} />
    </Pressable>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.08,
  shadowRadius: 4,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
};

const styles = StyleSheet.create({
  button: {
    minHeight: TAP,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonCompact: { minHeight: 44, paddingHorizontal: space.md },
  chip: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 4, gap: 4 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.sm },
  cardContent: { flex: 1, gap: space.sm },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  pill: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 14, fontWeight: '700' },
  banner: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md },
  iconButton: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' },
});
