import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '@parish/shared/strings';
import type { ParishChanges } from '@/lib/changes';
import { radius, space, type, useColors } from '@/lib/theme';
import { Button } from './ui';

/** "Times changed at St. Mary's: Confession · Saturday: was 4:00 PM, now 3:30 PM" + Got it. */
export function ChangesCard({ changes, onAcknowledge }: { changes: ParishChanges[]; onAcknowledge: (c: ParishChanges) => void }) {
  const c = useColors();
  if (!changes.length) return null;
  return (
    <View style={{ gap: space.md }} accessibilityRole="summary">
      {changes.map((p) => (
        <View key={p.slug} style={[styles.card, { backgroundColor: c.warningBg, borderColor: c.warningText }]}>
          <View style={styles.head}>
            <Ionicons name="notifications-outline" size={22} color={c.warningText} />
            <Text style={[type.subheading, { color: c.warningText, flex: 1 }]}>{t.saved.changedAt(p.name)}</Text>
          </View>
          {p.lines.map((l) => (
            <Text key={l} style={[type.body, { color: c.text }]}>• {l}</Text>
          ))}
          <View style={styles.actions}>
            <Button label={t.common.gotIt} icon="checkmark" compact onPress={() => onAcknowledge(p)} style={{ flex: 1 }} />
            <Button
              label={t.common.viewParish}
              variant="secondary"
              compact
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/parish/[slug]', params: { slug: p.slug } })}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
});
