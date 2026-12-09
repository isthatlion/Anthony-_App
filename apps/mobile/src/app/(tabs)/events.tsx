import type { ActivityKind } from '@parish/shared/community';
import { t } from '@parish/shared/strings';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deviceLocalDate } from '@parish/shared/display';
import { EventCard, KindChips } from '@/components/community';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import { Banner, Chip, Loading } from '@/components/ui';
import { COMMUNITY_RADII_KM, fetchNearbyEvents, type CommunityEvent } from '@/lib/api';
import type { Origin } from '@/lib/location';
import { useDistance } from '@/lib/settings';
import { configError } from '@/lib/supabase';
import { space, type, useColors } from '@/lib/theme';

export default function EventsScreen() {
  const [changing, setChanging] = useState(false);
  const c = useColors();
  if (configError) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
        <View style={styles.pad}><Banner icon="construct" text={configError} /></View>
      </SafeAreaView>
    );
  }
  return (
    <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
      {(origin) => <EventsView origin={origin} onChangeLocation={() => setChanging(true)} />}
    </LocationGate>
  );
}

type When = 'all' | 'week' | 'weekend' | 'month';
const WHENS: When[] = ['all', 'week', 'weekend', 'month'];

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** The dates (on this device) that a "when" choice covers; null = anytime. */
function whenWindow(when: When, now: Date): { from: string; to: string } | null {
  const today = deviceLocalDate(now);
  switch (when) {
    case 'all':
      return null;
    case 'week':
      return { from: today, to: deviceLocalDate(addDays(now, 6)) };
    case 'month':
      return { from: today, to: deviceLocalDate(addDays(now, 29)) };
    case 'weekend': {
      // Saturday and Sunday; on Sunday, just today. Friday evenings count as the weekend too.
      const dow = now.getDay();
      if (dow === 0) return { from: today, to: today };
      const sat = addDays(now, 6 - dow);
      return { from: dow === 5 || dow === 6 ? today : deviceLocalDate(addDays(sat, -1)), to: deviceLocalDate(addDays(sat, 1)) };
    }
  }
}

interface Result {
  key: string;
  rows: CommunityEvent[] | null;
  radiusKm: number;
  savedAt: number | null;
  error: string | null;
}

function EventsView({ origin, onChangeLocation }: { origin: Origin; onChangeLocation: () => void }) {
  const c = useColors();
  const { radiusLabel } = useDistance();
  const [kind, setKind] = useState<ActivityKind | null>(null);
  const [when, setWhen] = useState<When>('all');
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const requestKey = JSON.stringify([origin.lat, origin.lng, kind, when, tick]);
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchNearbyEvents(origin, kind, whenWindow(when, new Date()))
      .then((r) => live && setResult({ key: requestKey, rows: r.data.rows, radiusKm: r.data.radiusKm, savedAt: r.savedAt, error: null }))
      .catch(() => live && setResult((cur) => ({
        key: requestKey, rows: cur?.rows ?? null, radiusKm: cur?.radiusKm ?? COMMUNITY_RADII_KM[0]!, savedAt: null, error: t.community.loadError,
      })));
    return () => {
      live = false;
    };
  }, [origin, kind, when, requestKey]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const rows = result?.rows ?? null;

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{t.community.eventsTitle}</Text>
        <LocationRow origin={origin} onChange={onChangeLocation} />
      </View>
      <Text style={[type.body, { color: c.muted }]}>{t.community.eventsIntro}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {WHENS.map((w) => (
          <Chip key={w} label={t.community.when[w]!} icon={w === 'all' ? 'calendar-outline' : undefined} selected={when === w} onPress={() => setWhen(w)} />
        ))}
      </ScrollView>
      <KindChips value={kind} onChange={setKind} />
      {result && !loading && result.rows?.length && result.radiusKm > COMMUNITY_RADII_KM[0]! ? (
        <Text style={[type.small, { color: c.muted }]}>{t.community.widened(radiusLabel(result.radiusKm))}</Text>
      ) : null}
      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.community.offline} /> : null}
      {result?.error && !loading ? <Banner icon="alert-circle" text={result.error} /> : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={loading && !rows ? [] : rows ?? []}
        keyExtractor={(g) => g.id}
        contentContainerStyle={[styles.pad, { gap: space.md }]}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <Loading style={{ marginTop: space.lg, alignSelf: 'center' }} />
          ) : result?.error ? undefined : (
            <Text style={[type.body, { color: c.muted, textAlign: 'center', marginTop: space.xl }]}>
              {kind && when === 'all' ? t.community.noneOfKind : t.community.noEvents}
            </Text>
          )
        }
        renderItem={({ item }) => <EventCard event={item} />}
        refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={refresh} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  chips: { gap: space.sm, paddingRight: space.lg },
});
