import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { font, radius, space, TAP, type, useColors } from '@/lib/theme';
import type { IconName } from './ui';

/** A titled block of rows, like an iOS settings group. */
export function MenuGroup({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Text style={[type.small, { color: c.muted, fontFamily: font.bold, marginLeft: space.xs }]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.border }]}>{children}</View>
      {hint ? <Text style={[type.small, { color: c.muted, marginLeft: space.xs }]}>{hint}</Text> : null}
    </View>
  );
}

/** One tappable row: icon, label, optional detail on the right, chevron or checkmark. */
export function MenuRow({
  icon,
  label,
  detail,
  onPress,
  selected,
  destructive,
  first,
}: {
  icon?: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
  /** Shows a checkmark instead of a chevron (for choosing one option). */
  selected?: boolean;
  destructive?: boolean;
  first?: boolean;
}) {
  const c = useColors();
  const color = destructive ? c.danger : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={22} color={destructive ? c.danger : c.primary} /> : null}
      <Text style={[type.body, { color, flex: 1 }]}>{label}</Text>
      {detail ? <Text style={[type.small, { color: c.muted }]}>{detail}</Text> : null}
      {selected === undefined ? (
        destructive ? null : <Ionicons name="chevron-forward" size={20} color={c.muted} />
      ) : selected ? (
        <Ionicons name="checkmark" size={22} color={c.primary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TAP + 8, paddingHorizontal: space.lg, paddingVertical: space.sm },
});
