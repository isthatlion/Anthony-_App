import Ionicons from '@expo/vector-icons/Ionicons';
import {
  SERVICE_LABELS,
  describeWhen,
  deviceLocalDate,
  formatDate,
  formatTime,
  languageName,
  serviceLabel,
  serviceNoun,
  showsRange,
  verificationStateOf,
  weeklySchedule,
} from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmallMap } from '@/components/MapPane';
import { TrustBadge } from '@/components/TrustBadge';
import { Banner, Button, Card, IconButton, Loading, Pill } from '@/components/ui';
import { addToCalendar } from '@/lib/calendar';
import { EventCard, GroupCard } from '@/components/community';
import {
  fetchParish,
  fetchParishCommunity,
  toScheduleService,
  type CommunityEvent,
  type CommunityGroup,
  type ParishDetail,
  type ParishException,
} from '@/lib/api';
import { useFavourites } from '@/lib/favourites';
import { callParish, openDirections, openWebsite } from '@/lib/links';
import { font, space, type, useColors } from '@/lib/theme';

function hostOf(url: string) {
  return url.replace(/^https?:\/\//, '').split('/')[0];
}

function exceptionText(e: ParishException): string {
  const date = formatDate(e.start_date) + (e.end_date !== e.start_date ? ` – ${formatDate(e.end_date)}` : '');
  const what = e.service_type ? serviceNoun(e.service_type) : t.service.anyService;
  switch (e.kind) {
    case 'CANCELLED':
      return `${date}: ${e.reason ?? t.parish.cancelled}`;
    case 'REPLACED':
      return `${date}: ${e.reason ?? t.parish.timeChanged(formatTime(e.start_local!))}`;
    case 'ADDED':
      return `${date}: ${e.reason ?? t.parish.extra(what)}${e.start_local ? t.parish.at(formatTime(e.start_local)) : ''}`;
  }
}

export default function ParishScreen() {
  const c = useColors();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { isFavourite, toggle } = useFavourites();
  const [refreshTick, setRefreshTick] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    parish: ParishDetail | null;
    savedAt: number | null;
    error: string | null;
  } | null>(null);
  const [now, setNow] = useState(() => new Date());

  const requestKey = `${slug}:${refreshTick}`;
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchParish(slug)
      .then((r) => {
        if (!live) return;
        setResult({ key: requestKey, parish: r.data, savedAt: r.savedAt, error: null });
        setNow(new Date());
      })
      .catch(() => {
        if (live) {
          setResult((cur) => ({
            key: requestKey,
            parish: cur?.parish ?? null,
            savedAt: null,
            error: t.errors.loadParish,
          }));
        }
      });
    return () => {
      live = false;
    };
  }, [slug, requestKey]);

  const load = useCallback(() => setRefreshTick((t) => t + 1), []);
  const parish = result?.parish ?? null;

  // Groups and events load separately so a problem with them never hides the Mass times.
  const parishId = parish?.id ?? null;
  const [community, setCommunity] = useState<{ key: string; groups: CommunityGroup[]; events: CommunityEvent[] } | null>(null);
  useEffect(() => {
    if (!parishId) return;
    let live = true;
    fetchParishCommunity(parishId)
      .then((r) => live && setCommunity({ key: `${parishId}:${refreshTick}`, ...r.data }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [parishId, refreshTick]);
  const savedAt = result?.savedAt ?? null;
  const error = result?.error ?? null;

  const sections = useMemo(
    () =>
      parish
        ? weeklySchedule(
            // Regular schedule only; seasons are shown separately below.
            parish.service.filter((s) => !s.season_id).map((s) => toScheduleService(s, parish.service)),
          )
        : [],
    [parish],
  );

  const today = deviceLocalDate(now);
  const upcomingExceptions = (parish?.schedule_exception ?? [])
    .filter((e) => e.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const communityGroups = community?.key.startsWith(`${parish?.id}:`) ? community.groups : [];
  const communityEvents = (community?.key.startsWith(`${parish?.id}:`) ? community.events : [])
    .filter((e) => (e.ends_on ?? e.starts_on) >= today)
    .slice(0, 5);

  const upcomingSeasons = (parish?.schedule_season ?? [])
    .filter((x) => x.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  // Sources section: health-checked links only, in a fixed order.
  const sources = useMemo(() => {
    const order = { website: 0, website_schedule: 1, bulletin: 2, bulletin_listing: 3 } as const;
    return [...(parish?.sources ?? [])].sort((a, b) => order[a.kind] - order[b.kind]);
  }, [parish]);
  const linksChecked = useMemo(() => {
    const dates = (parish?.sources ?? []).map((x) => x.checked_at).filter((d): d is string => !!d).sort();
    return dates.length ? formatDate(dates[dates.length - 1]!) : null;
  }, [parish]);

  // The parish's own confirmation (dashboard edit or "Times are still correct"), newest first.
  const parishConfirmed = useMemo(() => {
    const dates = (parish?.service ?? [])
      .filter((x) => x.source_type === 'parish_dashboard' && x.last_verified_at)
      .map((x) => x.last_verified_at!)
      .sort();
    return dates.length ? formatDate(new Date(dates[dates.length - 1]!).toLocaleDateString('en-CA')) : null;
  }, [parish]);

  if (!parish) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: '' }} />
        {loading ? <Loading /> : <View style={styles.pad}><Banner icon="alert-circle" text={error ?? t.errors.parishNotFound} /></View>}
      </View>
    );
  }

  const fav = isFavourite(parish.slug);
  const multilingual = parish.languages.length > 1;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.pad, { gap: space.lg }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <Stack.Screen options={{ title: parish.name }} />

      <View style={{ gap: space.xs }}>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">
          {parish.name}
        </Text>
        <Text style={[type.body, { color: c.muted }]}>
          {parish.address_line}, {parish.city}
          {parish.postal_code ? ` ${parish.postal_code}` : ''}
        </Text>
        {parish.languages.length ? (
          <View style={styles.tags}>
            {parish.languages.map((l) => <Pill key={l} label={languageName(l)} />)}
          </View>
        ) : null}
      </View>

      {savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.parishCopy} /> : null}

      <View style={styles.actions}>
        {parish.phone ? (
          <Button label={t.common.call} icon="call" style={styles.action} onPress={() => callParish(parish.phone!, parish.name)}
            accessibilityLabel={t.parish.call(parish.name, parish.phone)} />
        ) : null}
        <Button label={t.common.directions} icon="navigate" style={styles.action} onPress={() => openDirections(parish.lat, parish.lng, parish.name)} />
      </View>
      <View style={styles.actions}>
        {parish.website ? (
          <Button label={t.common.website} icon="globe-outline" variant="secondary" style={styles.action} onPress={() => openWebsite(parish.website!)} />
        ) : null}
        <Button
          label={fav ? t.common.saved : t.common.save}
          icon={fav ? 'star' : 'star-outline'}
          variant="secondary"
          style={styles.action}
          onPress={() =>
            toggle({
              id: parish.id, slug: parish.slug, name: parish.name, address_line: parish.address_line,
              city: parish.city, phone: parish.phone, lat: parish.lat, lng: parish.lng,
            })
          }
          accessibilityLabel={fav ? t.common.unsaveParish(parish.name) : t.common.saveParish(parish.name)}
        />
      </View>

      <SmallMap lat={parish.lat} lng={parish.lng} name={parish.name} />

      {upcomingExceptions.length ? (
        <Card>
          <View style={styles.sectionTitle}>
            <Ionicons name="calendar-outline" size={20} color={c.highlightText} />
            <Text style={[type.subheading, { color: c.text }]}>{t.parish.changes}</Text>
          </View>
          {upcomingExceptions.map((e) => (
            <Text key={e.id} style={[type.body, { color: c.text }]}>{exceptionText(e)}</Text>
          ))}
        </Card>
      ) : null}

      {parish.upcoming.length ? (
        <Card>
          <Text style={[type.subheading, { color: c.text }]}>{t.parish.comingUp}</Text>
          {parish.upcoming.map((o, i) => {
            const w = describeWhen(
              { startsAt: o.starts_at, endsAt: o.ends_at, localDate: o.local_date, localStart: o.local_start, localEnd: o.local_end, showRange: showsRange(o.type) },
              now,
            );
            return (
              <View key={i} style={styles.upRow}>
                <Text style={[type.body, { color: c.text, flex: 1 }]}>
                  <Text style={{ fontFamily: font.bold }}>{w.day} · {w.time}</Text>
                  {'  '}
                  <Text style={{ color: c.muted }}>
                    {SERVICE_LABELS[o.type]}
                    {o.language && o.language !== 'en' ? ` · ${languageName(o.language)}` : ''}
                  </Text>
                  {o.note ? <Text style={{ color: c.highlightText }}>{`\n${o.note}`}</Text> : null}
                </Text>
                {w.inProgress ? <Pill label={t.common.now} tone="now" /> : null}
                <IconButton
                  icon="calendar-outline"
                  accessibilityLabel={t.parish.addA11y(SERVICE_LABELS[o.type], `${w.day} ${w.time}`)}
                  onPress={() =>
                    void addToCalendar({
                      occurrenceId: o.id,
                      title: serviceLabel(o.type, parish.rite, null),
                      parishName: parish.name,
                      location: `${parish.name}, ${parish.address_line}, ${parish.city}`,
                      startsAt: o.starts_at,
                      endsAt: o.ends_at,
                      details: o.note,
                    })
                  }
                />
              </View>
            );
          })}
        </Card>
      ) : null}

      <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">{t.parish.weekly}</Text>
      {/* A parish added without times yet (e.g. imported from a diocese's list). */}
      {parish.service.length === 0 ? (
        <Card>
          <Text style={[type.body, { color: c.text }]}>{t.parish.notEntered}</Text>
          <View style={styles.noTimesActions}>
            {parish.phone ? (
              <Button label={t.common.call} icon="call" variant="secondary" compact
                onPress={() => callParish(parish.phone!, parish.name)} accessibilityLabel={t.common.callParish(parish.name)} />
            ) : null}
            {parish.website ? (
              <Button label={t.common.website} icon="globe-outline" variant="secondary" compact
                onPress={() => openWebsite(parish.website!)} accessibilityLabel={t.common.openWebsite(parish.name)} />
            ) : null}
          </View>
        </Card>
      ) : null}
      {parish.service.length > 0 && (['MASS', 'CONFESSION', 'ADORATION', 'ROSARY'] as const).map((st) => {
        const section = sections.find((s) => s.type === st);
        const services = parish.service.filter((s) => s.type === st && !s.season_id);
        // The badge describes the least recently checked time in the section.
        const oldestService = services
          .filter((s) => s.last_verified_at)
          .sort((a, b) => a.last_verified_at!.localeCompare(b.last_verified_at!))[0];
        const rites = [...new Set(services.map((s) => serviceLabel(s.type, s.rite ?? parish.rite, s.form)))];
        if (!section) {
          if (st === 'ROSARY' || st === 'ADORATION') return null;
          return (
            <Card key={st}>
              <Text style={[type.subheading, { color: c.text }]}>{SERVICE_LABELS[st]}</Text>
              <Text style={[type.body, { color: c.muted }]}>{t.parish.notOnline}</Text>
              {parish.phone ? (
                <Button label={t.common.callToConfirm} icon="call" variant="secondary" compact style={{ alignSelf: 'flex-start' }}
                  onPress={() => callParish(parish.phone!, parish.name)} accessibilityLabel={t.parish.callToConfirmA11y(parish.name, serviceNoun(st))} />
              ) : null}
            </Card>
          );
        }
        return (
          <Card key={st}>
            <Text style={[type.subheading, { color: c.text }]}>{st === 'MASS' ? rites.join(` ${t.days.and} `) : section.title}</Text>
            {section.rows.map((row, i) => (
              <View key={i} style={styles.schedRow}>
                <Text style={[type.body, styles.dayCol, { color: c.text, fontFamily: font.bold }]}>{row.entries.length ? row.label : ''}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  {row.entries.length ? (
                    row.entries.map((e, j) => (
                      <Text key={j} style={[type.body, { color: c.text }]}>
                        {e.time}
                        {e.language && (multilingual || e.language !== 'en') ? (
                          <Text style={{ color: c.muted }}> · {languageName(e.language)}</Text>
                        ) : null}
                        {e.note ? <Text style={{ color: c.muted }}> · {e.note}</Text> : null}
                      </Text>
                    ))
                  ) : (
                    <Text style={[type.body, { color: c.text }]}>{row.label}</Text>
                  )}
                </View>
              </View>
            ))}
            <TrustBadge
              state={verificationStateOf(oldestService?.last_verified_at, now)}
              sourceType={oldestService?.source_type ?? null}
              sourceDate={oldestService?.source_date ?? null}
              verifiedAt={oldestService?.last_verified_at ?? null}
              sourceUrl={oldestService?.source_url}
              now={now}
            />
          </Card>
        );
      })}

      {upcomingSeasons.length ? (
        <>
          <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">{t.parish.special}</Text>
          {upcomingSeasons.map((season) => {
            const rows = weeklySchedule(
              parish.service
                .filter((s) => s.season_id === season.id)
                .map((s) => toScheduleService(s, parish.service)),
            );
            return (
              <Card key={season.id}>
                <View style={styles.sectionTitle}>
                  <Ionicons name="calendar-outline" size={20} color={c.highlightText} />
                  <Text style={[type.subheading, { color: c.text, flex: 1 }]}>{season.name}</Text>
                </View>
                <Text style={[type.small, { color: c.muted }]}>
                  {formatDate(season.start_date)}
                  {season.end_date !== season.start_date ? ` – ${formatDate(season.end_date)}` : ''}
                  {season.replaces_regular ? t.parish.replacesRegular : ''}
                </Text>
                {rows.length === 0 ? (
                  <Text style={[type.body, { color: c.muted }]}>{t.parish.tba}</Text>
                ) : (
                  rows.map((sec) => (
                    <View key={sec.type} style={{ gap: 2 }}>
                      <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{sec.title}</Text>
                      {sec.rows.map((row, i) => (
                        <Text key={i} style={[type.body, { color: c.text }]}>
                          {row.entries.length ? `${row.label}: ${row.entries.map((e) => e.time).join(', ')}` : row.label}
                        </Text>
                      ))}
                    </View>
                  ))
                )}
              </Card>
            );
          })}
        </>
      ) : null}

      {communityGroups.length || communityEvents.length ? (
        <View style={{ gap: space.md }}>
          <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">{t.community.parishSection}</Text>
          {communityEvents.length ? (
            <>
              <Text style={[type.subheading, { color: c.text }]}>{t.community.parishEvents}</Text>
              {communityEvents.map((e) => <EventCard key={e.id} event={e} showParish={false} />)}
            </>
          ) : null}
          {communityGroups.length ? (
            <>
              <Text style={[type.subheading, { color: c.text }]}>{t.community.parishGroups}</Text>
              {communityGroups.map((g) => <GroupCard key={g.id} group={g} showParish={false} />)}
            </>
          ) : null}
        </View>
      ) : null}

      {parish.notes ? <Text style={[type.body, { color: c.muted }]}>{parish.notes}</Text> : null}

      <Button
        label={t.parish.report}
        icon="flag-outline"
        variant="secondary"
        onPress={() => router.push({ pathname: '/report', params: { slug: parish.slug } })}
        accessibilityLabel={t.parish.reportA11y(parish.name)}
      />

      <View style={{ gap: space.sm }}>
        <Text style={[type.subheading, { color: c.text }]}>{t.parish.sources}</Text>
        <Text style={[type.small, { color: c.muted }]}>
          {t.parish.sourcesNote}
        </Text>
        {sources.map((x) => (
          <Pressable key={x.kind + x.url} onPress={() => openWebsite(x.url)} accessibilityRole="link" style={styles.sourceRow}>
            <Ionicons name={x.kind === 'website' ? 'globe-outline' : 'document-text-outline'} size={18} color={c.primary} />
            <Text style={[type.small, { color: c.primary, flex: 1 }]} numberOfLines={1}>
              {x.kind === 'website'
                ? t.parish.sourceWebsite
                : x.kind === 'website_schedule'
                  ? t.parish.sourceSchedule
                  : x.kind === 'bulletin'
                    ? t.parish.sourceBulletin(x.bulletin_date ? formatDate(x.bulletin_date) : '')
                    : t.parish.sourceBulletins}
              <Text style={{ color: c.muted }}> · {hostOf(x.url)}</Text>
            </Text>
          </Pressable>
        ))}
        {parishConfirmed ? (
          <View style={styles.sourceRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={c.primary} />
            <Text style={[type.small, { color: c.text, flex: 1 }]}>{t.parish.confirmedByParish(parishConfirmed)}</Text>
          </View>
        ) : null}
        {sources.length === 0 ? <Text style={[type.small, { color: c.muted }]}>{t.parish.noSources}</Text> : null}
        {linksChecked ? <Text style={[type.small, { color: c.muted }]}>{t.parish.linksChecked(linksChecked)}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  noTimesActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: 16, paddingBottom: 48 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  upRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 2 },
  schedRow: { flexDirection: 'row', gap: space.md, paddingVertical: 4 },
  dayCol: { width: 112 },
  warn: { flexDirection: 'row', gap: 6, alignItems: 'center', padding: space.sm, borderRadius: 8, marginTop: 4 },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
});
