import { eventLastDay, kindLabel } from '@parish/shared/community';
import { deviceLocalDate, formatDate, languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AboutCard, ContactCard, EventCard, PlaceCard, groupMeeting } from '@/components/community';
import { Banner, Loading, Pill } from '@/components/ui';
import { fetchGroup, type CommunityEvent, type CommunityGroup } from '@/lib/api';
import { font, space, type, useColors } from '@/lib/theme';

interface Result {
  key: string;
  data: { group: CommunityGroup; events: CommunityEvent[] } | null;
  savedAt: number | null;
  error: string | null;
}

export default function GroupScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const requestKey = `${id}:${tick}`;
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchGroup(id)
      .then((r) => live && setResult({ key: requestKey, data: r.data, savedAt: r.savedAt, error: null }))
      .catch(() => live && setResult((cur) => ({ key: requestKey, data: cur?.data ?? null, savedAt: null, error: t.community.notFound })));
    return () => {
      live = false;
    };
  }, [id, requestKey]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const [today] = useState(() => deviceLocalDate(new Date()));

  const data = result?.data ?? null;
  if (!data) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: '' }} />
        {loading ? <Loading /> : <View style={styles.pad}><Banner icon="alert-circle" text={result?.error ?? t.community.notFound} /></View>}
      </View>
    );
  }

  const { group, events } = data;
  const upcoming = events.filter(
    (e) => eventLastDay({ startsOn: e.starts_on, startLocal: e.start_local, endsOn: e.ends_on, endLocal: e.end_local }) >= today,
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.pad, { gap: space.lg }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
    >
      <Stack.Screen options={{ title: group.name }} />
      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{group.name}</Text>
        <Text style={[type.body, { color: c.muted }]}>{t.community.atParish(group.parish_name)}</Text>
        <View style={styles.tags}>
          <Pill label={kindLabel(group.kind)} tone="accent" />
          {group.language ? <Pill label={languageName(group.language)} /> : null}
        </View>
      </View>

      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.parishCopy} /> : null}

      <Text style={[type.heading, { color: c.text, fontFamily: font.bold }]}>{groupMeeting(group)}</Text>

      <AboutCard text={group.description} />
      <PlaceCard item={group} />
      <ContactCard item={group} title={group.name} />

      {upcoming.length ? (
        <View style={{ gap: space.md }}>
          <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">{t.community.upcomingEvents}</Text>
          {/* No "Hosted by" here: this is the host's own page. */}
          {upcoming.map((e) => <EventCard key={e.id} event={{ ...e, group_name: null }} showParish={false} />)}
        </View>
      ) : null}

      {group.last_verified_at ? (
        <Text style={[type.small, { color: c.muted }]}>
          {t.community.confirmed(formatDate(new Date(group.last_verified_at).toLocaleDateString('en-CA')))}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});
