import { SERVICE_LABELS, languageName, serviceNoun } from '@parish/shared/display';
import type { ServiceType } from '@parish/shared/types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OccurrenceCard, ParishCard, UnlistedRow } from '@/components/cards';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import { MapPane, type MapPin } from '@/components/MapPane';
import { Banner, Chip, Segmented } from '@/components/ui';
import {
  NEARBY_RADII_KM,
  UPCOMING_RADII_KM,
  fetchNearby,
  fetchUpcoming,
  type NearbyParish,
  type UpcomingService,
} from '@/lib/api';
import type { Origin } from '@/lib/location';
import { configError } from '@/lib/supabase';
import { radius, serif, space, type, useColors } from '@/lib/theme';

type View_ = 'parishes' | 'upcoming';

interface Result {
  key: string;
  parishes: NearbyParish[] | null;
  upcoming: UpcomingService[] | null;
  nearbyKm: number;
  upcomingKm: number;
  savedAt: number | null;
  error: string | null;
}
type Layout = 'list' | 'map';

const TYPES: ServiceType[] = ['MASS', 'CONFESSION', 'ADORATION', 'ROSARY'];

function timeAgo(ts: number) {
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export default function ParishesScreen() {
  const [changing, setChanging] = useState(false);
  const c = useColors();
  if (configError) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
        <View style={styles.pad}>
          <Banner icon="construct" text={configError} />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
      {(origin) => <ParishesView origin={origin} onChangeLocation={() => setChanging(true)} />}
    </LocationGate>
  );
}

/** Parishes near the user, by distance, as a list or map. Secondary to the question-first home. */
function ParishesView({ origin, onChangeLocation }: { origin: Origin; onChangeLocation: () => void }) {
  const c = useColors();
  const [view, setView] = useState<View_>('parishes');
  const [layout, setLayout] = useState<Layout>('list');
  const [serviceType, setServiceType] = useState<ServiceType | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [showLanguages, setShowLanguages] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [now, setNow] = useState(() => new Date());

  // A request is identified by its inputs; `loading` = the shown result is for older inputs.
  const requestKey = JSON.stringify([origin.lat, origin.lng, serviceType, language, refreshTick]);
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    const filters = { type: serviceType, language };
    // Both lists are always fetched: "Up next" also shows parishes without published times.
    Promise.all([fetchNearby(origin, filters), fetchUpcoming(origin, filters)])
      .then(([n, u]) => {
        if (!live) return;
        setResult({
          key: requestKey,
          parishes: n.data.rows,
          upcoming: u.data.rows,
          nearbyKm: n.data.radiusKm,
          upcomingKm: u.data.radiusKm,
          savedAt: n.savedAt ?? u.savedAt,
          error: null,
        });
        setNow(new Date());
      })
      .catch(() => {
        if (!live) return;
        setResult((r) => ({
          key: requestKey,
          parishes: r?.parishes ?? null,
          upcoming: r?.upcoming ?? null,
          nearbyKm: r?.nearbyKm ?? NEARBY_RADII_KM[0]!,
          upcomingKm: r?.upcomingKm ?? UPCOMING_RADII_KM[0]!,
          savedAt: null,
          error: "We couldn't load parishes. Check your internet connection and try again.",
        }));
      });
    return () => {
      live = false;
    };
  }, [origin, serviceType, language, requestKey]);

  const load = useCallback(() => setRefreshTick((t) => t + 1), []);
  const parishes = result?.parishes ?? null;
  const upcoming = result?.upcoming ?? null;
  const savedAt = result?.savedAt ?? null;
  const error = result?.key === requestKey ? result.error : null;

  // Keep "Happening now" / "Starts in…" fresh.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const languages = useMemo(() => {
    const all = new Set<string>();
    parishes?.forEach((p) => p.languages.forEach((l) => all.add(l)));
    if (language) all.add(language);
    return [...all].sort((a, b) => languageName(a).localeCompare(languageName(b)));
  }, [parishes, language]);

  const { parishList, notPublished } = useMemo(() => {
    const all = parishes ?? [];
    const scheduled = all.filter((p) => p.match_status === 'scheduled');
    const rest = all.filter((p) => p.match_status !== 'scheduled');
    // With no filter, the Parishes list shows everything by distance; with a filter, parishes
    // with matching times come first and the rest follow with "Call to confirm".
    return { parishList: serviceType || language ? [...scheduled, ...rest] : all, notPublished: rest };
  }, [parishes, serviceType, language]);

  const pins: MapPin[] = useMemo(() => {
    if (view === 'upcoming') {
      const seen = new Set<string>();
      return (upcoming ?? [])
        .filter((u) => !seen.has(u.parish_slug) && seen.add(u.parish_slug))
        .map((u) => ({
          key: u.parish_slug, slug: u.parish_slug, name: u.parish_name, lat: u.lat, lng: u.lng,
          distance_m: u.distance_m, subtitle: u.address_line,
        }));
    }
    return parishList.map((p) => ({
      key: p.slug, slug: p.slug, name: p.name, lat: p.lat, lng: p.lng, distance_m: p.distance_m, subtitle: p.address_line,
    }));
  }, [view, upcoming, parishList]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View>
        <Text style={[type.title, { color: c.text }]}>Parishes</Text>
        <LocationRow origin={origin} onChange={onChangeLocation} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" selected={serviceType === null} onPress={() => setServiceType(null)} />
        {TYPES.map((t) => (
          <Chip key={t} label={SERVICE_LABELS[t]} selected={serviceType === t} onPress={() => setServiceType(serviceType === t ? null : t)} />
        ))}
        <Chip
          label={language ? languageName(language) : 'Any language'}
          icon="language"
          selected={!!language}
          onPress={() => setShowLanguages((s) => !s)}
        />
      </ScrollView>

      {showLanguages && (
        <View style={[styles.langBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Chip label="Any language" selected={!language} onPress={() => { setLanguage(null); setShowLanguages(false); }} />
          {languages.map((l) => (
            <Chip key={l} label={languageName(l)} selected={language === l} onPress={() => { setLanguage(l); setShowLanguages(false); }} />
          ))}
        </View>
      )}

      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'parishes', label: 'Parishes', icon: 'business-outline' },
          { value: 'upcoming', label: 'Up next', icon: 'time-outline' },
        ]}
      />
      <Segmented
        value={layout}
        onChange={setLayout}
        options={[
          { value: 'list', label: 'List', icon: 'list' },
          { value: 'map', label: 'Map', icon: 'map-outline' },
        ]}
      />

      {view === 'parishes' && result && result.nearbyKm > NEARBY_RADII_KM[0]! && (
        <Text style={[type.small, { color: c.muted }]}>
          Few parishes nearby, so we searched up to {result.nearbyKm} km.
        </Text>
      )}
      {savedAt ? <Banner icon="cloud-offline-outline" text={`You're offline. Showing results saved ${timeAgo(savedAt)}.`} /> : null}
      {error ? <Banner icon="alert-circle" text={error} /> : null}
      {view === 'upcoming' && (
        <Text style={[type.small, { color: c.muted }]}>
          {serviceType ? SERVICE_LABELS[serviceType] : 'Everything'} in the next 7 days within {result?.upcomingKm ?? UPCOMING_RADII_KM[0]} km, soonest first.
        </Text>
      )}
    </View>
  );

  const empty = loading ? (
    <ActivityIndicator style={{ marginTop: space.xl }} />
  ) : (
    <Text style={[type.body, { color: c.muted, textAlign: 'center', marginTop: space.xl }]}>
      Nothing found nearby. Try another filter or location.
    </Text>
  );

  if (layout === 'map') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
        <View style={[styles.pad, { flex: 1 }]}>
          {header}
          <MapPane origin={origin} pins={pins} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      {view === 'parishes' ? (
        <FlatList
          data={parishList}
          keyExtractor={(p) => p.id}
          contentContainerStyle={[styles.pad, { gap: space.md }]}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          renderItem={({ item }) => <ParishCard parish={item} filterType={serviceType} now={now} />}
          refreshControl={<RefreshControl refreshing={loading && !!parishes} onRefresh={load} />}
        />
      ) : (
        <FlatList
          data={upcoming ?? []}
          keyExtractor={(u) => String(u.occurrence_id)}
          contentContainerStyle={[styles.pad, { gap: space.md }]}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          renderItem={({ item }) => <OccurrenceCard item={item} now={now} />}
          refreshControl={<RefreshControl refreshing={loading && !!upcoming} onRefresh={load} />}
          ListFooterComponent={
            (serviceType || language) && notPublished.length ? (
              <View style={{ gap: space.md, marginTop: space.lg }}>
                <Text style={[type.heading, { color: c.text, fontFamily: serif }]}>Also nearby</Text>
                <Text style={[type.small, { color: c.muted }]}>
                  We don’t have {serviceType ? serviceNoun(serviceType) : 'these'} times for these parishes. Call to check.
                </Text>
                {notPublished.slice(0, 8).map((p) => (
                  <UnlistedRow key={p.id} parish={p} filterType={serviceType} />
                ))}
              </View>
            ) : undefined
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  chips: { gap: space.sm, paddingRight: space.lg },
  langBox: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
});
