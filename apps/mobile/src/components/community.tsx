import { ACTIVITY_KINDS, describeEventWhen, describeMeeting, kindLabel, type ActivityKind } from '@parish/shared/community';
import { languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CommunityEvent, CommunityGroup } from '@/lib/api';
import { callParish, openAddress, openDirections, openWebsite, sendEmail } from '@/lib/links';
import { useDistance } from '@/lib/settings';
import { font, space, type, useColors } from '@/lib/theme';
import { Button, Card, Chip, type IconName } from './ui';

export function openGroup(id: string) {
  router.push({ pathname: '/group/[id]', params: { id } });
}

export function openEvent(id: string) {
  router.push({ pathname: '/event/[id]', params: { id } });
}

export function groupMeeting(g: CommunityGroup) {
  return describeMeeting({ rrule: g.rrule, startLocal: g.start_local, durationMin: g.duration_min, scheduleNote: g.schedule_note });
}

export function eventWhen(e: CommunityEvent) {
  return describeEventWhen({ startsOn: e.starts_on, startLocal: e.start_local, endsOn: e.ends_on, endLocal: e.end_local });
}

function nonEnglish(lang: string | null) {
  return lang && lang !== 'en' ? languageName(lang) : null;
}

/** "Men · St. Paul's Basilica · 1.7 km" (parish and distance left out on the parish's own page). */
function metaLine(item: CommunityGroup | CommunityEvent, distance: (m: number) => string, showParish: boolean) {
  return [
    kindLabel(item.kind),
    nonEnglish(item.language),
    showParish ? item.parish_name : null,
    showParish && item.distance_m != null ? distance(item.distance_m) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function GroupCard({ group, showParish = true }: { group: CommunityGroup; showParish?: boolean }) {
  const c = useColors();
  const { distance } = useDistance();
  const meeting = groupMeeting(group);
  const meta = metaLine(group, distance, showParish);
  return (
    <Card onPress={() => openGroup(group.id)} accessibilityLabel={[group.name, meeting, meta].join(', ')} accessibilityHint={t.community.opensDetails}>
      <Text style={[type.subheading, { color: c.text }]}>{group.name}</Text>
      <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{meeting}</Text>
      <Text style={[type.small, { color: c.muted }]}>{meta}</Text>
    </Card>
  );
}

export function EventCard({ event, showParish = true }: { event: CommunityEvent; showParish?: boolean }) {
  const c = useColors();
  const { distance } = useDistance();
  const when = eventWhen(event);
  const meta = metaLine(event, distance, showParish);
  return (
    <Card onPress={() => openEvent(event.id)} accessibilityLabel={[event.title, when, meta].join(', ')} accessibilityHint={t.community.opensDetails}>
      <Text style={[type.body, { color: c.highlightText, fontFamily: font.bold }]}>{when}</Text>
      <Text style={[type.subheading, { color: c.text }]}>{event.title}</Text>
      <Text style={[type.small, { color: c.muted }]}>{meta}</Text>
      {event.group_name ? (
        <Text style={[type.small, { color: c.muted }]}>{t.community.hostedBy(event.group_name)}</Text>
      ) : null}
    </Card>
  );
}

/** "All", then each kind, as a scrolling row of chips. */
export function KindChips({ value, onChange }: { value: ActivityKind | null; onChange: (k: ActivityKind | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      <Chip label={t.community.allKinds} selected={value === null} onPress={() => onChange(null)} />
      {ACTIVITY_KINDS.filter((k) => k !== 'other').map((k) => (
        <Chip key={k} label={kindLabel(k)} selected={value === k} onPress={() => onChange(value === k ? null : k)} />
      ))}
    </ScrollView>
  );
}

function SectionTitle({ icon, label }: { icon: IconName; label: string }) {
  const c = useColors();
  return (
    <View style={styles.sectionTitle}>
      <Ionicons name={icon} size={20} color={c.highlightText} />
      <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">{label}</Text>
    </View>
  );
}

/** "Where": the room and address, or the parish itself, with directions and a link to the parish. */
export function PlaceCard({ item }: { item: CommunityGroup | CommunityEvent }) {
  const c = useColors();
  const elsewhere = !!item.address;
  const name = item.location_name ?? (elsewhere ? null : item.parish_name);
  return (
    <Card>
      <SectionTitle icon="location-outline" label={t.community.where} />
      {name ? <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{name}</Text> : null}
      <Text style={[type.body, { color: c.text }]}>
        {elsewhere ? item.address : `${item.parish_address}, ${item.parish_city}`}
      </Text>
      {item.location_name && !elsewhere ? (
        <Text style={[type.small, { color: c.muted }]}>{t.community.atParish(item.parish_name)}</Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          label={t.common.directions}
          icon="navigate"
          variant="secondary"
          compact
          onPress={() => (elsewhere ? openAddress(item.address!) : openDirections(item.lat, item.lng, item.parish_name))}
        />
        <Button
          label={t.community.viewParish}
          icon="business-outline"
          variant="secondary"
          compact
          onPress={() => router.push({ pathname: '/parish/[slug]', params: { slug: item.parish_slug } })}
        />
      </View>
    </Card>
  );
}

/** Who to ask: the group's contact if given, else nothing here (the parish page has the office). */
export function ContactCard({ item, title }: { item: CommunityGroup | CommunityEvent; title: string }) {
  const c = useColors();
  if (!item.contact_name && !item.contact_email && !item.contact_phone && !item.website) return null;
  const who = item.contact_name ?? title;
  return (
    <Card>
      <SectionTitle icon="chatbubble-ellipses-outline" label={t.community.contact} />
      {item.contact_name ? <Text style={[type.body, { color: c.text }]}>{item.contact_name}</Text> : null}
      <View style={styles.buttons}>
        {item.contact_phone ? (
          <Button label={t.common.call} icon="call" variant="secondary" compact
            accessibilityLabel={t.community.callA11y(who)} onPress={() => callParish(item.contact_phone!, who)} />
        ) : null}
        {item.contact_email ? (
          <Button label={t.community.email} icon="mail-outline" variant="secondary" compact
            accessibilityLabel={t.community.emailA11y(who)} onPress={() => sendEmail(item.contact_email!, title)} />
        ) : null}
        {item.website ? (
          <Button label={t.common.website} icon="globe-outline" variant="secondary" compact
            accessibilityLabel={t.common.openWebsite(title)} onPress={() => openWebsite(item.website!)} />
        ) : null}
      </View>
    </Card>
  );
}

export function AboutCard({ text }: { text: string | null }) {
  const c = useColors();
  if (!text) return null;
  return (
    <Card>
      <SectionTitle icon="information-circle-outline" label={t.community.about} />
      <Text style={[type.body, { color: c.text }]}>{text}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { gap: space.sm, paddingRight: space.lg },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
});
