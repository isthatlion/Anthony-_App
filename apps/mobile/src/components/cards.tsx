import {
  describeWhen,
  serviceLabel,
  serviceNoun,
  isStale,
  languageName,
  linkedNote,
  showsRange,
} from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import type { ServiceType } from '@parish/shared/types';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import type { NearbyParish, UpcomingService } from '@/lib/api';
import { useFavourites } from '@/lib/favourites';
import { addToCalendar } from '@/lib/calendar';
import { callParish, openDirections, openWebsite } from '@/lib/links';
import { useDistance } from '@/lib/settings';
import { font, space, type, useColors } from '@/lib/theme';
import { TrustBadge } from './TrustBadge';
import { Button, Card, IconButton, Pill } from './ui';

function openParish(slug: string) {
  router.push({ pathname: '/parish/[slug]', params: { slug } });
}

function nonEnglish(lang: string | null) {
  return lang && lang !== 'en' ? languageName(lang) : null;
}

/** Shown when a parish publishes no times for the selected service. */
function CallToConfirm({ parish, filterType }: { parish: NearbyParish; filterType: ServiceType | null }) {
  const c = useColors();
  const what = filterType ? serviceLabel(filterType) : t.service.label.OTHER;
  const notEntered = parish.match_status === 'not_entered';
  const message = notEntered
    ? t.card.notEntered
    : parish.match_status === 'unscheduled' && parish.match_notes
      ? `${what}: ${parish.match_notes}`
      : t.card.notPublished(what);
  return (
    <View style={styles.confirm}>
      <Text style={[type.body, { color: c.text }]}>{message}</Text>
      <View style={styles.actions}>
        {parish.phone ? (
          <Button
            label={notEntered ? t.common.call : t.common.callToConfirm}
            icon="call"
            variant="secondary"
            compact
            onPress={() => callParish(parish.phone!, parish.name)}
            accessibilityLabel={
              notEntered
                ? t.common.callParish(parish.name)
                : t.card.callToConfirmA11y(parish.name, filterType ? serviceNoun(filterType) : t.service.anyService)
            }
          />
        ) : null}
        {notEntered && parish.website ? (
          <Button
            label={t.common.website}
            icon="globe-outline"
            variant="secondary"
            compact
            onPress={() => openWebsite(parish.website!)}
            accessibilityLabel={t.common.openWebsite(parish.name)}
          />
        ) : null}
      </View>
      {!parish.phone && !notEntered ? (
        <Text style={[type.small, { color: c.muted }]}>{t.card.noPhone}</Text>
      ) : null}
    </View>
  );
}

export function ParishCard({ parish, filterType, now }: { parish: NearbyParish; filterType: ServiceType | null; now: Date }) {
  const c = useColors();
  const { distance } = useDistance();
  const { isFavourite, toggle } = useFavourites();
  const fav = isFavourite(parish.slug);
  const when =
    parish.next_starts_at && parish.next_type
      ? describeWhen(
          {
            startsAt: parish.next_starts_at,
            endsAt: parish.next_ends_at!,
            localDate: parish.next_local_date!,
            localStart: parish.next_local_start!,
            localEnd: parish.next_local_end!,
            showRange: showsRange(parish.next_type),
          },
          now,
        )
      : null;
  const lang = nonEnglish(parish.next_language);
  const stale = isStale(parish.last_verified_at, now);
  const nextLabel = when && parish.next_type ? t.card.next(serviceNoun(parish.next_type)) : null;

  return (
    <Card
      onPress={() => openParish(parish.slug)}
      accessibilityLabel={[
        parish.name,
        distance(parish.distance_m),
        when && nextLabel ? `${nextLabel} ${when.day} ${when.time}` : null,
      ]
        .filter(Boolean)
        .join(', ')}
      aside={
        <IconButton
          icon={fav ? 'star' : 'star-outline'}
          color={fav ? c.highlightText : c.muted}
          accessibilityLabel={fav ? t.common.unsaveParish(parish.name) : t.common.saveParish(parish.name)}
          onPress={() =>
            toggle({
              id: parish.id, slug: parish.slug, name: parish.name, address_line: parish.address_line,
              city: parish.city, phone: parish.phone, lat: parish.lat, lng: parish.lng,
            })
          }
        />
      }
      footer={when && nextLabel ? null : <CallToConfirm parish={parish} filterType={filterType} />}
    >
      <View style={{ gap: 2 }}>
        <Text style={[type.subheading, { color: c.text }]}>{parish.name}</Text>
        <Text style={[type.small, { color: c.muted }]}>
          {distance(parish.distance_m)} · {parish.address_line}, {parish.city}
        </Text>
      </View>

      {when && nextLabel ? (
        <View style={{ gap: 4 }}>
          {when.status && <Pill label={when.status} tone={when.inProgress ? 'now' : 'accent'} />}
          <Text style={[type.body, { color: c.text }]}>
            <Text style={{ color: c.muted }}>{nextLabel}: </Text>
            <Text style={{ fontFamily: font.bold }}>
              {when.day} · {when.time}
            </Text>
            {lang ? <Text style={{ color: c.muted }}> · {lang}</Text> : null}
          </Text>
          {parish.next_note ? <Text style={[type.small, { color: c.highlightText }]}>{parish.next_note}</Text> : null}
        </View>
      ) : null}

      {stale && when ? (
        <Text style={[type.small, { color: c.warningText }]}>{t.card.stale}</Text>
      ) : null}
    </Card>
  );
}

export function OccurrenceCard({ item, now }: { item: UpcomingService; now: Date }) {
  const c = useColors();
  const { distance } = useDistance();
  const when = describeWhen(
    {
      startsAt: item.starts_at,
      endsAt: item.ends_at,
      localDate: item.local_date,
      localStart: item.local_start,
      localEnd: item.local_end,
      showRange: showsRange(item.type),
    },
    now,
  );
  const lang = nonEnglish(item.language);
  const label = serviceLabel(item.type, item.rite, item.form);
  return (
    <Card
      onPress={() => openParish(item.parish_slug)}
      accessibilityLabel={`${label} ${when.day} ${when.time}${when.status ? `, ${when.status}` : ''}, at ${item.parish_name}, ${distance(item.distance_m)}`}
      footer={
        <View style={{ gap: space.sm, marginTop: space.xs }}>
          <View style={styles.actions}>
            <Button
              label={t.common.directions}
              icon="navigate"
              variant="secondary"
              compact
              style={{ flex: 1 }}
              onPress={() => openDirections(item.lat, item.lng, item.parish_name)}
              accessibilityLabel={t.common.directionsTo(item.parish_name)}
            />
            {item.phone ? (
              <Button
                label={t.common.call}
                icon="call"
                variant="secondary"
                compact
                style={{ flex: 1 }}
                onPress={() => callParish(item.phone!, item.parish_name)}
                accessibilityLabel={t.common.callParish(item.parish_name)}
              />
            ) : null}
          </View>
          <Button
            label={t.common.addToCalendar}
            icon="calendar-outline"
            variant="secondary"
            compact
            onPress={() =>
              void addToCalendar({
                occurrenceId: item.occurrence_id,
                title: label,
                parishName: item.parish_name,
                location: `${item.parish_name}, ${item.address_line}, ${item.city}`,
                startsAt: item.starts_at,
                endsAt: item.ends_at,
                details: item.note ?? item.service_notes,
              })
            }
            accessibilityLabel={t.card.addA11y(label, item.parish_name, `${when.day} ${when.time}`)}
          />
        </View>
      }
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1, gap: 4 }}>
          {when.status && <Pill label={when.status} tone={when.inProgress ? 'now' : 'accent'} />}
          <Text style={[type.heading, { color: c.text }]}>
            {when.day} · {when.time}
          </Text>
          <Text style={[type.body, { color: c.muted }]}>
            {label}
            {lang ? ` · ${lang}` : ''}
          </Text>
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={[type.subheading, { color: c.text }]}>{item.parish_name}</Text>
        <Text style={[type.small, { color: c.muted }]}>
          {distance(item.distance_m)} · {item.address_line}, {item.city}
        </Text>
      </View>
      {item.note ? <Text style={[type.small, { color: c.highlightText }]}>{item.note}</Text> : null}
      {linkedNote({ relation: item.linked_relation, massStart: item.linked_mass_start }) ? (
        <Text style={[type.small, { color: c.muted }]}>
          {linkedNote({ relation: item.linked_relation, massStart: item.linked_mass_start })}
        </Text>
      ) : null}
      {item.service_notes ? <Text style={[type.small, { color: c.muted }]}>{item.service_notes}</Text> : null}
      <TrustBadge
        state={item.verification_state}
        sourceType={item.source_type}
        sourceDate={item.source_date}
        verifiedAt={item.last_verified_at}
        sourceUrl={item.source_url}
        now={now}
      />
    </Card>
  );
}

/** Compact row for parishes without published times, under the "Up next" list. */
export function UnlistedRow({ parish, filterType }: { parish: NearbyParish; filterType: ServiceType | null }) {
  const c = useColors();
  const { distance } = useDistance();
  return (
    <Card
      onPress={() => openParish(parish.slug)}
      accessibilityLabel={`${parish.name}, ${distance(parish.distance_m)}`}
      footer={<CallToConfirm parish={parish} filterType={filterType} />}
    >
      <Text style={[type.subheading, { color: c.text }]}>{parish.name}</Text>
      <Text style={[type.small, { color: c.muted }]}>
        {distance(parish.distance_m)} · {parish.address_line}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  confirm: { gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
});
