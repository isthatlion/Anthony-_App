import Ionicons from '@expo/vector-icons/Ionicons';
import { deviceLocalDate, formatDay } from '@parish/shared/display';
import { upcomingFeasts, type Feast } from '@parish/shared/liturgical';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { Pill } from '@/components/ui';
import { radius, serif, space, TAP, type, useColors } from '@/lib/theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function feastDates(f: Feast, today: string): string {
  if (f.endDate === f.date) return formatDay(f.date, today);
  return `${formatDay(f.date, today)} – ${formatDay(f.endDate, today)}`;
}

/** Upcoming feasts and seasons that usually have special schedules. */
export default function HolyDaysScreen() {
  const c = useColors();
  const [today] = useState(() => deviceLocalDate(new Date()));
  const sections = useMemo(() => {
    const byMonth = new Map<string, Feast[]>();
    // Holy Week appears as one entry; its individual days are inside it.
    for (const f of upcomingFeasts(today, 365).filter((x) => !['Palm Sunday'].includes(x.name))) {
      const key = `${MONTHS[Number(f.date.slice(5, 7)) - 1]} ${f.date.slice(0, 4)}`;
      byMonth.set(key, [...(byMonth.get(key) ?? []), f]);
    }
    return [...byMonth.entries()].map(([title, data]) => ({ title, data }));
  }, [today]);

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <SectionList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.pad}
        sections={sections}
        keyExtractor={(f) => f.id}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ gap: space.xs, marginBottom: space.md }}>
            <Text style={[type.title, { color: c.text }]}>Holy Days & Holy Week</Text>
            <Text style={[type.body, { color: c.muted }]}>
              Special times nearby. In Canada, Christmas and January 1 are holy days of obligation, along with every Sunday.
            </Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={[type.subheading, { color: c.muted, marginTop: space.lg, marginBottom: space.sm }]}>{section.title}</Text>
        )}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        renderItem={({ item: f }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/holy-days/[id]', params: { id: f.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${f.name}, ${feastDates(f, today)}${f.obligation ? ', holy day of obligation' : ''}`}
            style={({ pressed }) => [styles.row, { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[type.subheading, { color: c.text, fontFamily: serif }]}>{f.name}</Text>
              <Text style={[type.body, { color: c.muted }]}>{feastDates(f, today)}</Text>
              {f.obligation ? <Pill label="Holy day of obligation" tone="accent" /> : null}
              {f.note ? <Text style={[type.small, { color: c.muted }]}>{f.note}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={22} color={c.muted} />
          </Pressable>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, minHeight: TAP + 24 },
});
