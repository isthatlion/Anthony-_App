import { eventLastDay, kindLabel } from '@parish/shared/community';
import { deviceLocalDate, languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AboutCard, ContactCard, PlaceCard, eventWhen, openGroup } from '@/components/community';
import { Banner, Loading, Pill } from '@/components/ui';
import { fetchEvent, type CommunityEvent } from '@/lib/api';
import { font, space, type, useColors } from '@/lib/theme';

interface Result {
  key: string;
  event: CommunityEvent | null;
  savedAt: number | null;
  error: string | null;
}

export default function EventScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const requestKey = `${id}:${tick}`;
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchEvent(id)
      .then((r) => live && setResult({ key: requestKey, event: r.data, savedAt: r.savedAt, error: null }))
      .catch(() => live && setResult((cur) => ({ key: requestKey, event: cur?.event ?? null, savedAt: null, error: t.community.notFound })));
    return () => {
      live = false;
    };
  }, [id, requestKey]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const [today] = useState(() => deviceLocalDate(new Date()));

  const event = result?.event ?? null;
  // Over (it can still be loaded for a day after): say so rather than show it as upcoming.
  const over =
    event && eventLastDay({ startsOn: event.starts_on, startLocal: event.start_local, endsOn: event.ends_on, endLocal: event.end_local }) < today;
  if (!event || over) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: '' }} />
        {loading && !event ? <Loading /> : <View style={styles.pad}><Banner icon="alert-circle" text={result?.error ?? t.community.notFound} /></View>}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.pad, { gap: space.lg }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
    >
      <Stack.Screen options={{ title: event.title }} />
      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{event.title}</Text>
        <Text style={[type.body, { color: c.muted }]}>{t.community.atParish(event.parish_name)}</Text>
        <View style={styles.tags}>
          <Pill label={kindLabel(event.kind)} tone="accent" />
          {event.language ? <Pill label={languageName(event.language)} /> : null}
        </View>
      </View>

      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.parishCopy} /> : null}

      <Text style={[type.heading, { color: c.highlightText, fontFamily: font.bold }]}>{eventWhen(event)}</Text>

      {event.group_id && event.group_name ? (
        <Pressable
          onPress={() => openGroup(event.group_id!)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.host, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="people-outline" size={20} color={c.primary} />
          <Text style={[type.body, { color: c.primary, fontFamily: font.bold, flex: 1 }]}>{t.community.hostedBy(event.group_name)}</Text>
          <Ionicons name="chevron-forward" size={18} color={c.primary} />
        </Pressable>
      ) : null}

      <AboutCard text={event.description} />
      <PlaceCard item={event} />
      <ContactCard item={event} title={event.title} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  host: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 },
});
