import Ionicons from '@expo/vector-icons/Ionicons';
import {
  deviceLocalDate,
  formatDay,
  formatTime,
  formatTimeRange,
  languageName,
  linkedNote,
  serviceLabel,
  showsRange,
} from '@parish/shared/display';
import { liturgicalYear } from '@parish/shared/liturgical';
import { t } from '@parish/shared/strings';
import type { ServiceType } from '@parish/shared/types';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import { TrustBadge } from '@/components/TrustBadge';
import { Banner, Button, Chip, Loading, Pill } from '@/components/ui';
import { addToCalendar } from '@/lib/calendar';
import { fetchDaySchedule, type DayScheduleRow } from '@/lib/api';
import type { Origin } from '@/lib/location';
import { useDistance } from '@/lib/settings';
import { font, radius, serif, space, type, useColors } from '@/lib/theme';

const TYPES: (ServiceType | null)[] = [null, 'MASS', 'CONFESSION', 'ADORATION'];

export default function FeastScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const year = Number(id.slice(0, 4));
  const feast = liturgicalYear(year).find((f) => f.id === id);
  const [changing, setChanging] = useState(false);
  if (!feast) return <Banner icon="alert-circle" text={t.errors.dayNotFound} />;
  return (
    <>
      <Stack.Screen options={{ title: feast.name }} />
      <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
        {(origin) => <FeastSchedule origin={origin} feastId={feast.id} onChangeLocation={() => setChanging(true)} />}
      </LocationGate>
    </>
  );
}

interface Result {
  key: string;
  rows: DayScheduleRow[] | null;
  radiusKm: number;
  savedAt: number | null;
  error: boolean;
}

function FeastSchedule({ origin, feastId, onChangeLocation }: { origin: Origin; feastId: string; onChangeLocation: () => void }) {
  const c = useColors();
  const { radiusLabel } = useDistance();
  const year = Number(feastId.slice(0, 4));
  const days = useMemo(() => liturgicalYear(year), [year]);
  const feast = days.find((f) => f.id === feastId)!;
  const [serviceType, setServiceType] = useState<ServiceType | null>(null);
  const [specialOnly, setSpecialOnly] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [now] = useState(() => new Date());
  const today = deviceLocalDate(now);
  const key = JSON.stringify([origin.lat, origin.lng, feast.id, serviceType]);
  const loading = result?.key !== key;

  useEffect(() => {
    let live = true;
    fetchDaySchedule(origin, feast.date, feast.endDate, serviceType)
      .then((r) => live && setResult({ key, rows: r.data.rows, radiusKm: r.data.radiusKm, savedAt: r.savedAt, error: false }))
      .catch(() => live && setResult({ key, rows: null, radiusKm: 25, savedAt: null, error: true }));
    return () => {
      live = false;
    };
  }, [origin, feast.date, feast.endDate, serviceType, key]);

  // Group by date; name each day of a range (Holy Thursday, Good Friday…).
  const groups = useMemo(() => {
    const rows = (result?.rows ?? []).filter((r) => !specialOnly || r.is_special);
    const byDate = new Map<string, DayScheduleRow[]>();
    for (const r of rows) byDate.set(r.local_date, [...(byDate.get(r.local_date) ?? []), r]);
    return [...byDate.entries()].map(([date, items]) => ({
      date,
      title: days.find((d) => d.date === date && d.date === d.endDate)?.name ?? null,
      items,
    }));
  }, [result, specialOnly, days]);

  const anySpecial = (result?.rows ?? []).some((r) => r.is_special);
  // Parishes that have announced anything special for these days. Elsewhere, regular times
  // are shown but flagged: parishes often change their schedule on feasts.
  const announced = useMemo(
    () => new Set((result?.rows ?? []).filter((r) => r.is_special).map((r) => r.parish_id)),
    [result],
  );
  const beyondWindow = (result?.rows ?? []).length > 0 && (result?.rows ?? []).every((r) => r.row_kind !== 'service');

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={[styles.pad, { gap: space.md }]}>
      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{feast.name}</Text>
        <Text style={[type.body, { color: c.muted }]}>
          {feast.endDate === feast.date ? formatDay(feast.date, today) : `${formatDay(feast.date, today)} – ${formatDay(feast.endDate, today)}`}
        </Text>
        {feast.obligation ? <Pill label={t.common.holyDayOfObligation} tone="accent" /> : null}
        {feast.note ? <Text style={[type.small, { color: c.muted }]}>{feast.note}</Text> : null}
        <LocationRow origin={origin} onChange={onChangeLocation} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {TYPES.map((st) => (
          <Chip key={st ?? 'all'} label={st ? serviceLabel(st) : t.service.everything} selected={serviceType === st} onPress={() => setServiceType(st)} />
        ))}
        <Chip label={t.holyDays.specialOnly} icon="star-outline" selected={specialOnly} onPress={() => setSpecialOnly(!specialOnly)} />
      </ScrollView>

      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.lastSaved} /> : null}
      {result?.error ? <Banner icon="alert-circle" text={t.errors.loadTimes} /> : null}
      {loading && <Loading style={{ marginTop: space.md }} />}

      {!loading && beyondWindow && (
        <Banner
          icon="information-circle-outline"
          tone="info"
          text={t.holyDays.announcedSoFar}
        />
      )}
      {!loading && result && !result.error && groups.length === 0 && (
        <View style={[styles.empty, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[type.body, { color: c.text }]}>
            {specialOnly || !anySpecial
              ? t.holyDays.noneSpecial
              : t.holyDays.nothing}
          </Text>
          <Text style={[type.small, { color: c.muted }]}>
            {t.holyDays.hint}
          </Text>
        </View>
      )}

      {groups.map((g) => (
        <View key={g.date} style={{ gap: space.sm }}>
          <Text style={[type.heading, { color: c.text, fontFamily: serif }]}>
            {formatDay(g.date, today)}{g.title && g.title !== feast.name ? ` · ${g.title}` : ''}
          </Text>
          {g.items.map((r, i) => (
            <Row key={`${r.occurrence_id ?? 'x'}-${i}`} r={r} now={now} unannounced={!r.is_special && !announced.has(r.parish_id) ? feast.name : null} />
          ))}
        </View>
      ))}
      {result && groups.length > 0 && (
        <Text style={[type.small, { color: c.muted }]}>{t.common.within(radiusLabel(result.radiusKm))}</Text>
      )}
    </ScrollView>
  );
}

function Row({ r, now, unannounced }: { r: DayScheduleRow; now: Date; unannounced: string | null }) {
  const c = useColors();
  const { distance } = useDistance();
  const label = r.type ? serviceLabel(r.type, r.rite, r.form) : t.service.everything;
  const open = () => router.push({ pathname: '/parish/[slug]', params: { slug: r.parish_slug } });

  if (r.row_kind === 'cancelled') {
    return (
      <Pressable onPress={open} accessibilityRole="button" style={[styles.card, { backgroundColor: c.warningBg, borderColor: c.warningBg }]}>
        <View style={styles.headRow}>
          <Ionicons name="close-circle-outline" size={22} color={c.warningText} />
          <Text style={[type.subheading, { color: c.warningText, flex: 1 }]}>
            {t.holyDays.cancelled(r.type ? `${label}${r.local_start ? ` (${formatTime(r.local_start)})` : ''}` : t.holyDays.allServices)}
          </Text>
        </View>
        <Text style={[type.body, { color: c.text }]}>{r.parish_name} · {distance(r.distance_m)}</Text>
        {r.reason ? <Text style={[type.small, { color: c.warningText }]}>{r.reason}</Text> : null}
      </Pressable>
    );
  }

  const time = r.local_start
    ? r.type && showsRange(r.type) && r.local_end
      ? formatTimeRange(r.local_start, r.local_end)
      : formatTime(r.local_start)
    : '';
  const lang = r.language && r.language !== 'en' ? languageName(r.language) : null;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: r.is_special ? c.highlight : c.border }]}>
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${time} ${label} at ${r.parish_name}${r.is_special ? t.holyDays.specialA11y(r.reason ?? '') : ''}`}
      style={({ pressed }) => [{ gap: space.xs, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={styles.headRow}>
        <Text style={[type.heading, { color: c.text }]}>{time}</Text>
        <Text style={[type.body, { color: c.muted, flex: 1 }]}>{label}{lang ? ` · ${lang}` : ''}</Text>
      </View>
      {r.is_special ? (
        <View style={styles.headRow}>
          <Ionicons name="star" size={16} color={c.highlightText} />
          <Text style={[type.small, { color: c.highlightText, fontFamily: font.bold, flex: 1 }]}>{r.reason ?? t.holyDays.specialTime}</Text>
        </View>
      ) : null}
      <Text style={[type.body, { color: c.text }]}>{r.parish_name} · {distance(r.distance_m)}</Text>
      {r.linked_relation ? (
        <Text style={[type.small, { color: c.muted }]}>{linkedNote({ relation: r.linked_relation, massStart: r.linked_mass_start })}</Text>
      ) : null}
      {unannounced ? (
        <View style={styles.headRow}>
          <Ionicons name="alert-circle-outline" size={18} color={c.warningText} />
          <Text style={[type.small, { color: c.warningText, flex: 1 }]}>
            {t.holyDays.usual(unannounced)}
          </Text>
        </View>
      ) : null}
      <TrustBadge
        state={r.verification_state}
        sourceType={r.source_type}
        sourceDate={r.source_date}
        verifiedAt={r.last_verified_at}
        sourceUrl={r.source_url}
        now={now}
      />
    </Pressable>
      {r.row_kind === 'service' && r.starts_at && r.ends_at ? (
        <Button
          label={t.common.addToCalendar}
          icon="calendar-outline"
          variant="secondary"
          compact
          style={{ alignSelf: 'flex-start', marginTop: space.xs }}
          onPress={() =>
            void addToCalendar({
              occurrenceId: r.occurrence_id,
              title: label,
              parishName: r.parish_name,
              location: `${r.parish_name}, ${r.address_line}, ${r.city}`,
              startsAt: r.starts_at!,
              endsAt: r.ends_at!,
              details: r.reason,
            })
          }
          accessibilityLabel={t.card.addA11y(label, r.parish_name, time)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: space.xxl },
  card: { borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  empty: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
});
