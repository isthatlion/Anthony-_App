import { ACTIVITY_KINDS, CHAT_NAMES, chatPlatform, describeCost, describeEventWhen, describeMeeting, kindLabel, rsvpKind, type ActivityKind } from '@parish/shared/community';
import { formatDate, languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { groupLogoUrl, type CommunityEvent, type CommunityGroup } from '@/lib/api';
import { callParish, openAddress, openDirections, openWebsite, sendEmail } from '@/lib/links';
import { useDistance } from '@/lib/settings';
import { font, space, type, useColors } from '@/lib/theme';
import { GroupSymbolIcon } from './icons';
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

type Item = CommunityGroup | CommunityEvent;

/** Every type of a group (main first), or an event's one type. */
export function kindsOf(item: Item): ActivityKind[] {
  return 'kinds' in item && item.kinds?.length ? item.kinds : [item.kind];
}

/** "Young adults · Bible study" */
export function kindsText(item: Item): string {
  return kindsOf(item).map(kindLabel).join(' · ');
}

/** The parish, or for a group not run by one, its place: "Second Cup, Toronto". */
export function hostLine(item: Item): string {
  return item.parish_name ?? [item.location_name, item.city].filter(Boolean).join(', ');
}

/** The whole place for calendar entries: "Parish hall, St. Paul's Basilica, 83 Power Street, Toronto". */
export function placeText(item: Item): string {
  const street = item.address
    ? [item.address, item.city].filter(Boolean).join(', ')
    : [item.parish_name, item.parish_address, item.parish_city].filter(Boolean).join(', ');
  return [item.location_name, street].filter(Boolean).join(', ');
}

/** "At St. Paul's Basilica", or for a group not run by a parish, the town. */
export function subtitle(item: Item): string {
  return item.parish_name ? t.community.atParish(item.parish_name) : [item.location_name, item.city].filter(Boolean).join(', ');
}

/** "Men · St. Paul's Basilica · 1.7 km" (parish and distance left out on the parish's own page). */
function metaLine(item: Item, distance: (m: number) => string, showParish: boolean) {
  return [
    kindsText(item),
    nonEnglish(item.language),
    showParish ? hostLine(item) || null : null,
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
  const street = elsewhere ? [item.address, item.city].filter(Boolean).join(', ') : `${item.parish_address}, ${item.parish_city}`;
  const slug = item.parish_slug;
  return (
    <Card>
      <SectionTitle icon="location-outline" label={t.community.where} />
      {name ? <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{name}</Text> : null}
      <Text style={[type.body, { color: c.text }]}>{street}</Text>
      {item.location_name && !elsewhere && item.parish_name ? (
        <Text style={[type.small, { color: c.muted }]}>{t.community.atParish(item.parish_name)}</Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          label={t.common.directions}
          icon="navigate"
          variant="secondary"
          compact
          onPress={() =>
            elsewhere && !item.own_place ? openAddress(street) : openDirections(item.lat, item.lng, name ?? street)
          }
        />
        {slug ? (
          <Button
            label={t.community.viewParish}
            icon="business-outline"
            variant="secondary"
            compact
            onPress={() => router.push({ pathname: '/parish/[slug]', params: { slug } })}
          />
        ) : null}
      </View>
    </Card>
  );
}

/** Who to ask, with the phone number and email address written out. */
export function ContactCard({ item, title }: { item: CommunityGroup | CommunityEvent; title: string }) {
  const c = useColors();
  if (!item.contact_name && !item.contact_email && !item.contact_phone) return null;
  const who = item.contact_name ?? title;
  return (
    <Card>
      <SectionTitle icon="chatbubble-ellipses-outline" label={t.community.contact} />
      {item.contact_name ? <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{item.contact_name}</Text> : null}
      {item.contact_phone ? (
        <ContactLine
          icon="call-outline"
          text={item.contact_phone}
          accessibilityLabel={`${t.community.callA11y(who)}, ${item.contact_phone}`}
          onPress={() => callParish(item.contact_phone!, who)}
        />
      ) : null}
      {item.contact_email ? (
        <ContactLine
          icon="mail-outline"
          text={item.contact_email}
          accessibilityLabel={`${t.community.emailA11y(who)}, ${item.contact_email}`}
          onPress={() => sendEmail(item.contact_email!, title)}
        />
      ) : null}
    </Card>
  );
}

function ContactLine({ icon, text, onPress, accessibilityLabel }: { icon: IconName; text: string; onPress: () => void; accessibilityLabel: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.line, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={c.primary} />
      <Text style={[type.body, { color: c.primary, fontFamily: font.bold, flex: 1 }]}>{text}</Text>
    </Pressable>
  );
}

/** The group's or event's own web page (often a page on the parish website). */
export function WebsiteCard({ url, title }: { url: string | null; title: string }) {
  const c = useColors();
  if (!url) return null;
  const shown = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return (
    <Card>
      <SectionTitle icon="globe-outline" label={t.community.website} />
      <Pressable
        onPress={() => openWebsite(url)}
        accessibilityRole="link"
        accessibilityLabel={t.common.openWebsite(title)}
        style={({ pressed }) => [styles.line, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[type.body, { color: c.primary, flex: 1, textDecorationLine: 'underline' }]} numberOfLines={2}>{shown}</Text>
        <Ionicons name="open-outline" size={18} color={c.primary} />
      </Pressable>
    </Card>
  );
}

const CHAT_ICONS: Record<ReturnType<typeof chatPlatform>, IconName> = {
  whatsapp: 'logo-whatsapp', telegram: 'paper-plane-outline', signal: 'chatbubble-ellipses-outline', discord: 'logo-discord',
  groupme: 'chatbubbles-outline', facebook: 'logo-facebook', other: 'chatbubbles-outline',
};

/** The group's own chat (WhatsApp, Telegram…). Joining may need approval there, in the chat app. */
export function ChatCard({ url, name }: { url: string | null | undefined; name: string }) {
  const c = useColors();
  if (!url?.trim()) return null;
  const platform = chatPlatform(url);
  const app = CHAT_NAMES[platform];
  return (
    <Card>
      <SectionTitle icon="chatbubbles-outline" label={t.community.chatTitle} />
      <Button
        label={t.community.chatButton(app)}
        icon={CHAT_ICONS[platform]}
        accessibilityLabel={t.community.chatA11y(name, app)}
        onPress={() => openWebsite(url.trim())}
      />
      <Text style={[type.small, { color: c.muted }]}>{t.community.chatNote(app)}</Text>
    </Card>
  );
}

/** Calendar · Save · Share, side by side, each icon above its label. */
export function ActionRow({ actions }: { actions: { label: string; icon: IconName; onPress: () => void; accessibilityLabel: string }[] }) {
  const c = useColors();
  return (
    <View style={styles.actionRow}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={a.accessibilityLabel}
          style={({ pressed }) => [styles.action, { backgroundColor: c.primarySoft, opacity: pressed ? 0.75 : 1 }]}
        >
          <Ionicons name={a.icon} size={22} color={c.primary} />
          <Text style={[type.small, { color: c.primary, fontFamily: font.bold }]} numberOfLines={1}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * A group's mark: its own logo (on white, rounded square, since logos are made for white), or its
 * type's standard symbol in a round badge.
 */
export function GroupMark({ group, size }: { group: CommunityGroup; size: number }) {
  const c = useColors();
  if (group.logo_path) {
    return (
      <Image
        source={{ uri: groupLogoUrl(group.logo_path) }}
        style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: c.border }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <GroupSymbolIcon kind={group.kind} size={Math.round(size * 0.55)} color={c.primary} />
    </View>
  );
}

/** A square-ish tile for the Groups grid: what kind, its name, and where. No meeting times. */
export function GroupTile({ group }: { group: CommunityGroup }) {
  const c = useColors();
  const { distance } = useDistance();
  const where = [hostLine(group), group.distance_m != null ? distance(group.distance_m) : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => openGroup(group.id)}
      accessibilityRole="button"
      accessibilityLabel={[group.name, kindsOf(group).map(kindLabel).join(', '), where].join(', ')}
      accessibilityHint={t.community.opensDetails}
      style={({ pressed }) => [styles.tile, { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.75 : 1 }]}
    >
      <GroupMark group={group} size={44} />
      <Text style={[type.body, { color: c.text, fontFamily: font.bold }]} numberOfLines={3}>{group.name}</Text>
      <Text style={[type.small, { color: c.highlightText, fontFamily: font.bold }]} numberOfLines={1}>{kindsText(group)}</Text>
      <View style={{ flex: 1 }} />
      <Text style={[type.small, { color: c.muted }]} numberOfLines={2}>{hostLine(group)}</Text>
      {group.distance_m != null ? <Text style={[type.small, { color: c.muted }]}>{distance(group.distance_m)}</Text> : null}
    </Pressable>
  );
}

/** "Free of charge", "Donate what you are able", or the amount. */
export function CostCard({ event }: { event: CommunityEvent }) {
  const c = useColors();
  const cost = describeCost(event.cost ?? null, event.cost_note ?? null);
  if (!cost) return null;
  return (
    <Card>
      <SectionTitle icon="pricetag-outline" label={t.community.costTitle} />
      <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{cost.headline}</Text>
      {cost.note ? <Text style={[type.body, { color: c.muted }]}>{cost.note}</Text> : null}
    </Card>
  );
}

/** Where the organizers want RSVPs: their web page or form, or an email address. */
export function RsvpCard({ event, today }: { event: CommunityEvent; today: string }) {
  const c = useColors();
  const rsvp = event.rsvp_url?.trim();
  if (!rsvp) return null;
  const email = rsvpKind(rsvp) === 'email';
  const closed = !!event.rsvp_by && event.rsvp_by < today;
  return (
    <Card>
      <SectionTitle icon="checkmark-done-outline" label={t.community.rsvpTitle} />
      <Text style={[type.body, { color: closed ? c.warningText : c.text }]}>
        {event.rsvp_by
          ? closed
            ? t.community.rsvpClosed(formatDate(event.rsvp_by))
            : t.community.rsvpBy(formatDate(event.rsvp_by))
          : t.community.rsvpAsked}
      </Text>
      <Button
        label={email ? t.community.rsvpEmailButton : t.community.rsvpButton}
        icon={email ? 'mail-outline' : 'open-outline'}
        variant={closed ? 'secondary' : 'primary'}
        style={{ marginTop: space.xs }}
        accessibilityLabel={t.community.rsvpA11y(event.title)}
        onPress={() => (email ? sendEmail(rsvp, `RSVP: ${event.title}`) : openWebsite(rsvp))}
      />
      {email ? <Text style={[type.small, { color: c.muted }]}>{rsvp}</Text> : null}
    </Card>
  );
}

export function DetailsCard({ text }: { text: string | null | undefined }) {
  const c = useColors();
  if (!text?.trim()) return null;
  return (
    <Card>
      <SectionTitle icon="document-text-outline" label={t.community.detailsTitle} />
      <Text style={[type.body, { color: c.text }]}>{text.trim()}</Text>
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
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  actionRow: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, minHeight: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: space.sm },
  tile: { flex: 1, minHeight: 190, borderWidth: 1, borderRadius: 16, padding: space.md, gap: space.xs },
});
