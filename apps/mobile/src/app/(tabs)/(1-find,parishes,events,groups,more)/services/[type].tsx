import { languageName, serviceCount, serviceNoun } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { SERVICE_TYPES, type ServiceType } from '@parish/shared/types';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { OccurrenceCard, UnlistedRow } from '@/components/cards';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import { Banner, Button, Chip, Loading, Segmented } from '@/components/ui';
import { fetchNearby, fetchUpcoming, type Filters, type NearbyParish, type UpcomingService } from '@/lib/api';
import type { Origin } from '@/lib/location';
import { useDistance, useSettings } from '@/lib/settings';
import { radius, serif, space, type, useColors } from '@/lib/theme';

type Window = 'now' | '2h' | 'today' | 'week';
type Sort = 'soonest' | 'nearest';

const WINDOWS: { value: Window; label: string }[] = (['now', '2h', 'today', 'week'] as const).map((value) => ({
  value,
  label: t.results.windows[value],
}));

const EASTERN = ['BYZANTINE', 'MARONITE', 'CHALDEAN', 'SYRO_MALABAR', 'SYRO_MALANKARA', 'ARMENIAN', 'COPTIC'];

/** "Now" = happening now or starting within 30 minutes. "Today" = until local midnight. */
function horizonFor(w: Window, now: Date): string {
  if (w === 'now') return '30 minutes';
  if (w === '2h') return '2 hours';
  if (w === 'week') return '7 days';
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return `${Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 60_000))} minutes`;
}

export default function ServicesScreen() {
  const { type: raw } = useLocalSearchParams<{ type: string }>();
  const serviceType = (SERVICE_TYPES as readonly string[]).includes(raw) ? (raw as ServiceType) : 'MASS';
  const [changing, setChanging] = useState(false);
  return (
    <>
      <Stack.Screen options={{ title: t.results.titles[serviceType] }} />
      <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
        {(origin) => <Results origin={origin} serviceType={serviceType} onChangeLocation={() => setChanging(true)} />}
      </LocationGate>
    </>
  );
}

interface Result {
  key: string;
  rows: UpcomingService[] | null;
  radiusKm: number;
  unlisted: NearbyParish[];
  savedAt: number | null;
  error: string | null;
}

function Results({ origin, serviceType, onChangeLocation }: { origin: Origin; serviceType: ServiceType; onChangeLocation: () => void }) {
  const c = useColors();
  const { radiusLabel } = useDistance();
  // Adoration is usually asked as "is there adoration now or soon?"; the rest as "when's the next one?".
  const { settings } = useSettings();
  const [window, setWindow] = useState<Window>(settings.defaultWindow ?? (serviceType === 'ADORATION' ? 'today' : 'week'));
  const [sort, setSort] = useState<Sort>('soonest');
  const [language, setLanguage] = useState<string | null>(settings.language);
  const [latin, setLatin] = useState(false);
  const [eastern, setEastern] = useState(false);
  const [showLanguages, setShowLanguages] = useState(false);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [now, setNow] = useState(() => new Date());

  const filters: Filters = useMemo(
    () => ({
      type: serviceType,
      language,
      form: latin ? 'EXTRAORDINARY' : null,
      rites: eastern ? EASTERN : null,
    }),
    [serviceType, language, latin, eastern],
  );
  const key = JSON.stringify([origin.lat, origin.lng, filters, window, tick]);
  const loading = result?.key !== key;

  useEffect(() => {
    let live = true;
    const started = new Date();
    Promise.all([
      fetchUpcoming(origin, filters, { horizon: horizonFor(window, started), limit: 60 }),
      fetchNearby(origin, filters),
    ])
      .then(([u, n]) => {
        if (!live) return;
        setResult({
          key,
          rows: u.data.rows,
          radiusKm: u.data.radiusKm,
          // "Call to check" suggestions only make sense for parishes that could offer this:
          // with a rite filter, parishes of that rite; never for the Latin Mass filter, since
          // most parishes don't offer it and listing them all would be noise.
          unlisted: filters.form
            ? []
            : n.data.rows
                .filter((p) => p.match_status !== 'scheduled')
                .filter((p) => !filters.rites || filters.rites.includes(p.rite))
                .slice(0, 6),
          savedAt: u.savedAt ?? n.savedAt,
          error: null,
        });
        setNow(new Date());
      })
      .catch(() => {
        if (!live) return;
        setResult((r) => ({
          key, rows: r?.rows ?? null, radiusKm: r?.radiusKm ?? 15, unlisted: r?.unlisted ?? [], savedAt: null,
          error: t.errors.loadTimes,
        }));
      });
    return () => {
      live = false;
    };
  }, [origin, filters, window, key]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const rows = useMemo(() => {
    const list = [...(result?.rows ?? [])];
    if (sort === 'nearest') list.sort((a, b) => a.distance_m - b.distance_m || a.starts_at.localeCompare(b.starts_at));
    return list;
  }, [result, sort]);

  const languages = useMemo(() => {
    const all = new Set<string>();
    result?.rows?.forEach((r) => r.language && all.add(r.language));
    if (language) all.add(language);
    return [...all].sort((a, b) => languageName(a).localeCompare(languageName(b)));
  }, [result, language]);

  const rite = eastern ? 'BYZANTINE' : null;
  const form = latin ? 'EXTRAORDINARY' : null;
  const label = serviceNoun(serviceType, rite, form);
  const windowText = t.results.windowPhrase[window];

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <LocationRow origin={origin} onChange={onChangeLocation} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={t.results.when}>
        {WINDOWS.map((w) => (
          <Chip key={w.value} label={w.label} selected={window === w.value} onPress={() => setWindow(w.value)} />
        ))}
      </ScrollView>
      <Segmented
        value={sort}
        onChange={setSort}
        options={[
          { value: 'soonest', label: t.results.soonest, icon: 'time-outline' },
          { value: 'nearest', label: t.results.nearest, icon: 'navigate-outline' },
        ]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={t.results.filters}>
        <Chip label={language ? languageName(language) : t.common.anyLanguage} icon="language" selected={!!language} onPress={() => setShowLanguages((s) => !s)} />
        {serviceType === 'MASS' && (
          <>
            <Chip label={t.service.latinMass} selected={latin} onPress={() => { setLatin(!latin); if (!latin) setEastern(false); }} />
            <Chip label={t.results.eastern} selected={eastern} onPress={() => { setEastern(!eastern); if (!eastern) setLatin(false); }} />
          </>
        )}
      </ScrollView>
      {showLanguages && (
        <View style={[styles.langBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Chip label={t.common.anyLanguage} selected={!language} onPress={() => { setLanguage(null); setShowLanguages(false); }} />
          {languages.map((l) => (
            <Chip key={l} label={languageName(l)} selected={language === l} onPress={() => { setLanguage(l); setShowLanguages(false); }} />
          ))}
        </View>
      )}
      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.lastSaved} /> : null}
      {result?.error ? <Banner icon="alert-circle" text={result.error} /> : null}
      {!loading && result?.rows && result.rows.length > 0 && (
        <View style={{ gap: 2 }}>
          <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">
            {t.results.found(rows.length, serviceCount(rows.length, serviceType, rite, form))}
          </Text>
          <Text style={[type.small, { color: c.muted }]}>{t.results.detail(windowText, radiusLabel(result.radiusKm))}</Text>
        </View>
      )}
    </View>
  );

  const empty = loading ? (
    <Loading style={{ marginTop: space.lg, alignSelf: 'center' }} />
  ) : (
    <View style={[styles.empty, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text style={[type.body, { color: c.text, textAlign: 'center' }]}>
        {t.results.nothing(windowText)}
      </Text>
      {window !== 'week' && (
        <Button label={t.results.showWeek} variant="secondary" onPress={() => setWindow('week')} />
      )}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      data={rows}
      keyExtractor={(r) => String(r.occurrence_id)}
      contentContainerStyle={[styles.pad, { gap: space.md }]}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      renderItem={({ item }) => <OccurrenceCard item={item} now={now} />}
      refreshControl={<RefreshControl refreshing={loading && !!result} onRefresh={() => setTick((t) => t + 1)} />}
      ListFooterComponent={
        result && result.unlisted.length > 0 ? (
          <View style={{ gap: space.md, marginTop: space.lg }}>
            <Text style={[type.heading, { color: c.text, fontFamily: serif }]}>{t.common.alsoNearby}</Text>
            <Text style={[type.small, { color: c.muted }]}>{t.results.unlisted(label)}</Text>
            {result.unlisted.map((p) => <UnlistedRow key={p.id} parish={p} filterType={serviceType} />)}
          </View>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: space.xxl },
  chips: { gap: space.sm, paddingRight: space.lg },
  langBox: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
  empty: { gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, marginTop: space.sm },
});
