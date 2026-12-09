import Ionicons from '@expo/vector-icons/Ionicons';
import { describeWhen, deviceLocalDate, formatDay, serviceLabel, showsRange } from '@parish/shared/display';
import { upcomingFeasts } from '@parish/shared/liturgical';
import { t } from '@parish/shared/strings';
import type { ServiceType } from '@parish/shared/types';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MonstranceIcon, RosaryIcon } from '@/components/icons';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import type { IconName } from '@/components/ui';
import { Banner, Button, Loading } from '@/components/ui';
import { fetchUpcoming, type UpcomingService } from '@/lib/api';
import { checkSavedChanges } from '@/lib/changes';
import { useFavourites } from '@/lib/favourites';
import { useSavedCommunity } from '@/lib/savedCommunity';
import type { Origin } from '@/lib/location';
import { configError } from '@/lib/supabase';
import { useDistance } from '@/lib/settings';
import { font, radius, space, TAP, type, useColors } from '@/lib/theme';

interface Question {
  type: ServiceType;
  title: string;
  /** An Ionicons name, or a custom icon component (monstrance, rosary). */
  icon: IconName | ((p: { size: number; color: string }) => ReactNode);
}

const QUESTIONS: Question[] = [
  { type: 'MASS', title: t.home.questions.MASS!, icon: 'book-outline' },
  { type: 'CONFESSION', title: t.home.questions.CONFESSION!, icon: 'chatbubbles-outline' },
  { type: 'ADORATION', title: t.home.questions.ADORATION!, icon: MonstranceIcon },
  { type: 'ROSARY', title: t.home.questions.ROSARY!, icon: RosaryIcon },
];

export default function HomeScreen() {
  const c = useColors();
  const [changing, setChanging] = useState(false);
  if (configError) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
        <View style={styles.pad}><Banner icon="construct" text={configError} /></View>
      </SafeAreaView>
    );
  }
  return (
    <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
      {(origin) => <Home origin={origin} onChangeLocation={() => setChanging(true)} />}
    </LocationGate>
  );
}

interface Summary {
  key: string;
  rows: UpcomingService[] | null;
  savedAt: number | null;
  error: boolean;
}

function Home({ origin, onChangeLocation }: { origin: Origin; onChangeLocation: () => void }) {
  const c = useColors();
  const { distance } = useDistance();
  const [tick, setTick] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [now, setNow] = useState(() => new Date());
  const key = `${origin.lat},${origin.lng},${tick}`;
  const loading = summary?.key !== key;

  // Changes at saved parishes since the user last looked (checked whenever Home is shown).
  const { favourites } = useFavourites();
  const savedCommunity = useSavedCommunity();
  const [changedCount, setChangedCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void checkSavedChanges(favourites).then((ch) => live && setChangedCount(ch.length));
      return () => {
        live = false;
      };
    }, [favourites]),
  );

  // One small request per question (the next few of each kind in the next 7 days). A single
  // "soonest 200 of anything" request fills up with Masses downtown and misses Monday's adoration.
  useEffect(() => {
    let live = true;
    Promise.all(
      QUESTIONS.map((q) => fetchUpcoming(origin, { type: q.type, language: null }, { horizon: '7 days', limit: 3 })),
    )
      .then((results) => {
        if (!live) return;
        const rows = results.flatMap((r) => r.data.rows);
        const savedAt = results.find((r) => r.savedAt)?.savedAt ?? null;
        setSummary({ key, rows, savedAt, error: false });
        setNow(new Date());
      })
      .catch(() => live && setSummary((s) => ({ key, rows: s?.rows ?? null, savedAt: null, error: true })));
    return () => {
      live = false;
    };
  }, [origin, key]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const today = deviceLocalDate(now);
  const nextFeast = upcomingFeasts(today, 400)[0]!;
  const feastWhen = formatDay(nextFeast.date, today);

  const nextByType = useMemo(() => {
    const m = new Map<ServiceType, UpcomingService>();
    const nowIso = now.toISOString();
    for (const r of summary?.rows ?? []) {
      if (r.ends_at > nowIso && !m.has(r.type)) m.set(r.type, r);
    }
    return m;
  }, [summary, now]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.pad, { gap: space.md }]}
        refreshControl={<RefreshControl refreshing={loading && !!summary} onRefresh={() => setTick((t) => t + 1)} />}
      >
        <View>
          <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{t.home.title}</Text>
          <LocationRow origin={origin} onChange={onChangeLocation} />
        </View>

        {changedCount > 0 ? (
          <Pressable
            onPress={() => router.push('/favourites')}
            accessibilityRole="button"
            style={[styles.changes, { backgroundColor: c.warningBg, borderColor: c.warningText }]}
          >
            <Ionicons name="notifications-outline" size={22} color={c.warningText} />
            <Text style={[type.body, { color: c.warningText, flex: 1, fontFamily: font.bold }]}>
              {t.home.changedAtSaved(changedCount)}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={c.warningText} />
          </Pressable>
        ) : favourites.length || savedCommunity.groups.length || savedCommunity.events.length ? (
          <Pressable
            onPress={() => router.push('/favourites')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.changes, { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons name="star" size={22} color={c.highlightText} />
            <Text style={[type.body, { color: c.text, flex: 1, fontFamily: font.bold }]}>
              {t.home.savedLink}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={c.muted} />
          </Pressable>
        ) : null}
        {summary?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.lastSaved} /> : null}
        {summary?.error && !summary.rows ? (
          <Banner icon="alert-circle" text={t.errors.loadTimes} />
        ) : null}

        {QUESTIONS.map((q) => {
          const next = nextByType.get(q.type);
          const when = next
            ? describeWhen(
                {
                  startsAt: next.starts_at, endsAt: next.ends_at, localDate: next.local_date,
                  localStart: next.local_start, localEnd: next.local_end, showRange: showsRange(next.type),
                },
                now,
              )
            : null;
          const hint = !summary
            ? null
            : when && next
              ? `${when.inProgress ? t.when.happeningNow : `${when.day} · ${when.time}`} · ${next.parish_name} · ${distance(next.distance_m)}`
              : t.home.nothingThisWeek;
          return (
            <Pressable
              key={q.type}
              onPress={() => router.push({ pathname: '/services/[type]', params: { type: q.type } })}
              accessibilityRole="button"
              accessibilityLabel={`${q.title}. ${hint ?? ''}`}
              style={({ pressed }) => [
                styles.question,
                { backgroundColor: c.surface, borderColor: when?.inProgress ? c.accentText : c.border, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: c.primarySoft }]}>
                {typeof q.icon === 'string' ? (
                  <Ionicons name={q.icon} size={28} color={c.primary} />
                ) : (
                  <q.icon size={34} color={c.primary} />
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[type.heading, { color: c.text }]}>{q.title}</Text>
                {hint === null ? (
                  <Loading />
                ) : (
                  <Text style={[type.small, { color: when?.inProgress ? c.accentText : c.muted, fontFamily: when?.inProgress ? font.bold : font.regular }]}>
                    {next && next.type === 'MASS' && serviceLabel(next.type, next.rite, next.form) !== t.service.label.MASS
                      ? `${serviceLabel(next.type, next.rite, next.form)} · `
                      : ''}
                    {hint}
                  </Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={22} color={c.muted} />
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => router.push('/holy-days')}
          accessibilityRole="button"
          accessibilityLabel={t.home.holyDaysA11y(nextFeast.name, feastWhen)}
          style={({ pressed }) => [styles.question, { backgroundColor: c.surface, borderColor: c.gold, opacity: pressed ? 0.8 : 1 }]}
        >
          <View style={[styles.iconWrap, { backgroundColor: c.primarySoft }]}>
            <Ionicons name="calendar-outline" size={28} color={c.highlightText} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.heading, { color: c.text }]}>{t.home.holyDays}</Text>
            <Text style={[type.small, { color: c.muted }]}>{t.home.nextFeast(nextFeast.name, feastWhen)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={c.muted} />
        </Pressable>

        <Button
          label={t.home.browse}
          icon="business-outline"
          variant="secondary"
          onPress={() => router.push('/parishes')}
          style={{ marginTop: space.sm }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  question: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: TAP * 2,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  changes: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1.5 },
  iconWrap: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
