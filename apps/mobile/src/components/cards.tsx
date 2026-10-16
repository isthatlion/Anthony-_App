import {
  SERVICE_LABELS,
  describeWhen,
  serviceLabel,
  serviceNoun,
  formatDistance,
  isStale,
  languageName,
  showsRange,
} from '@parish/shared/display';
import type { ServiceType } from '@parish/shared/types';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import type { NearbyParish, UpcomingService } from '@/lib/api';
import { useFavourites } from '@/lib/favourites';
import { addToCalendar } from '@/lib/calendar';
import { callParish, openDirections, openWebsite } from '@/lib/links';
import { space, type, useColors } from '@/lib/theme';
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
  const what = filterType ? serviceLabel(filterType) : 'Service';
  const notEntered = parish.match_status === 'not_entered';
  const message = notEntered
    ? 'We haven’t added this parish’s times yet.'
    : parish.match_status === 'unscheduled' && parish.match_notes
      ? `${what}: ${parish.match_notes}`
      : `${what} times aren't published online.`;
  return (
    <View style={styles.confirm}>
      <Text style={[type.body, { color: c.text }]}>{message}</Text>
      <View style={styles.actions}>
        {parish.phone ? (
          <Button
            label={notEntered ? 'Call' : 'Call to confirm'}
            icon="call"
            variant="secondary"
            compact
            onPress={() => callParish(parish.phone!, parish.name)}
            accessibilityLabel={`Call ${parish.name}${notEntered ? '' : ` to confirm ${filterType ? serviceNoun(filterType) : 'service'} times`}`}
          />
        ) : null}
        {notEntered && parish.website ? (
          <Button
            label="Website"
            icon="globe-outline"
            variant="secondary"
            compact
            onPress={() => openWebsite(parish.website!)}
            accessibilityLabel={`Open ${parish.name} website`}
          />
        ) : null}
      </View>
      {!parish.phone && !notEntered ? (
        <Text style={[type.small, { color: c.muted }]}>No phone number listed. Please check the parish website.</Text>
      ) : null}
    </View>
  );
}

export function ParishCard({ parish, filterType, now }: { parish: NearbyParish; filterType: ServiceType | null; now: Date }) {
  const c = useColors();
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
  const nextLabel = when && parish.next_type ? `Next ${SERVICE_LABELS[parish.next_type].toLowerCase()}` : null;

  return (
    <Card
      onPress={() => openParish(parish.slug)}
      accessibilityLabel={[
        parish.name,
        formatDistance(parish.distance_m),
        when && nextLabel ? `${nextLabel} ${when.day} ${when.time}` : null,
      ]
        .filter(Boolean)
        .join(', ')}
      aside={
        <IconButton
          icon={fav ? 'star' : 'star-outline'}
          color={fav ? c.gold : c.muted}
          accessibilityLabel={fav ? `Remove ${parish.name} from saved` : `Save ${parish.name}`}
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
          {formatDistance(parish.distance_m)} · {parish.address_line}, {parish.city}
        </Text>
      </View>

      {when && nextLabel ? (
        <View style={{ gap: 4 }}>
          {when.status && <Pill label={when.status} tone={when.inProgress ? 'now' : 'accent'} />}
          <Text style={[type.body, { color: c.text }]}>
            <Text style={{ color: c.muted }}>{nextLabel}: </Text>
            <Text style={{ fontWeight: '700' }}>
              {when.day} · {when.time}
            </Text>
            {lang ? <Text style={{ color: c.muted }}> · {lang}</Text> : null}
          </Text>
          {parish.next_note ? <Text style={[type.small, { color: c.gold }]}>{parish.next_note}</Text> : null}
        </View>
      ) : null}

      {stale && when ? (
        <Text style={[type.small, { color: c.warningText }]}>Not verified recently, so please call to confirm.</Text>
      ) : null}
    </Card>
  );
}

export function OccurrenceCard({ item, now }: { item: UpcomingService; now: Date }) {
  const c = useColors();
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
      accessibilityLabel={`${label} ${when.day} ${when.time}${when.status ? `, ${when.status}` : ''}, at ${item.parish_name}, ${formatDistance(item.distance_m)}`}
      footer={
        <View style={{ gap: space.sm, marginTop: space.xs }}>
          <View style={styles.actions}>
            <Button
              label="Directions"
              icon="navigate"
              variant="secondary"
              compact
              style={{ flex: 1 }}
              onPress={() => openDirections(item.lat, item.lng, item.parish_name)}
              accessibilityLabel={`Directions to ${item.parish_name}`}
            />
            {item.phone ? (
              <Button
                label="Call"
                icon="call"
                variant="secondary"
                compact
                style={{ flex: 1 }}
                onPress={() => callParish(item.phone!, item.parish_name)}
                accessibilityLabel={`Call ${item.parish_name}`}
              />
            ) : null}
          </View>
          <Button
            label="Add to calendar"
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
            accessibilityLabel={`Add ${label} at ${item.parish_name}, ${when.day} ${when.time}, to your calendar`}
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
          {formatDistance(item.distance_m)} · {item.address_line}, {item.city}
        </Text>
      </View>
      {item.note ? <Text style={[type.small, { color: c.gold }]}>{item.note}</Text> : null}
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
  return (
    <Card
      onPress={() => openParish(parish.slug)}
      accessibilityLabel={`${parish.name}, ${formatDistance(parish.distance_m)}`}
      footer={<CallToConfirm parish={parish} filterType={filterType} />}
    >
      <Text style={[type.subheading, { color: c.text }]}>{parish.name}</Text>
      <Text style={[type.small, { color: c.muted }]}>
        {formatDistance(parish.distance_m)} · {parish.address_line}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  confirm: { gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
});
