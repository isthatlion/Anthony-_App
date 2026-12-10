import { eventLastDay, kindLabel, nextMeetingDate } from '@parish/shared/community';
import { deviceLocalDate, formatDate, languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GroupMark, AboutCard, ActionRow, ChatCard, ContactCard, EventCard, PlaceCard, WebsiteCard, groupMeeting, kindsOf, placeText, subtitle } from '@/components/community';
import { Banner, Button, Loading, Pill } from '@/components/ui';
import { fetchGroup, groupLogoUrl, type CommunityEvent, type CommunityGroup } from '@/lib/api';
import { addGroupToCalendar } from '@/lib/calendar';
import { openWebsite } from '@/lib/links';
import { useSavedCommunity } from '@/lib/savedCommunity';
import { shareLink } from '@/lib/share';
import { font, space, type, useColors } from '@/lib/theme';


interface Result {
  key: string;
  data: { group: CommunityGroup; events: CommunityEvent[] } | null;
  savedAt: number | null;
  error: string | null;
}

export default function GroupScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const requestKey = `${id}:${tick}`;
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchGroup(id)
      .then((r) => live && setResult({ key: requestKey, data: r.data, savedAt: r.savedAt, error: null }))
      .catch(() => live && setResult((cur) => ({ key: requestKey, data: cur?.data ?? null, savedAt: null, error: t.community.notFound })));
    return () => {
      live = false;
    };
  }, [id, requestKey]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const { isSavedGroup, toggleGroup } = useSavedCommunity();
  const [today] = useState(() => deviceLocalDate(new Date()));

  const data = result?.data ?? null;
  if (!data) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: '' }} />
        {loading ? <Loading /> : <View style={styles.pad}><Banner icon="alert-circle" text={result?.error ?? t.community.notFound} /></View>}
      </View>
    );
  }

  const { group, events } = data;
  const saved = isSavedGroup(group.id);
  const firstMeeting = nextMeetingDate(group.rrule, today);
  const upcoming = events.filter(
    (e) => eventLastDay({ startsOn: e.starts_on, startLocal: e.start_local, endsOn: e.ends_on, endLocal: e.end_local }) >= today,
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={[styles.pad, { gap: space.lg }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
    >
      <Stack.Screen options={{ title: group.name }} />
      {group.banner_path ? (
        <Image
          source={{ uri: groupLogoUrl(group.banner_path) }}
          style={[styles.banner, { backgroundColor: c.surface }]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          accessible={false}
        />
      ) : null}
      <View style={{ gap: space.xs }}>
        <View style={{ marginBottom: space.xs }}>
          <GroupMark group={group} size={64} />
        </View>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{group.name}</Text>
        <Text style={[type.body, { color: c.muted }]}>{subtitle(group)}</Text>
        <View style={styles.tags}>
          {kindsOf(group).map((k) => <Pill key={k} label={kindLabel(k)} tone="accent" />)}
          {group.language ? <Pill label={languageName(group.language)} /> : null}
        </View>
      </View>

      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.offline.parishCopy} /> : null}

      {group.join_url ? (
        <View style={{ gap: space.xs }}>
          <Button
            label={t.community.join}
            icon="person-add-outline"
            onPress={() => openWebsite(group.join_url!)}
            accessibilityLabel={t.community.joinA11y(group.name)}
          />
          <Text style={[type.small, { color: c.muted, textAlign: 'center' }]}>{t.community.joinNote}</Text>
        </View>
      ) : null}

      <ActionRow
        actions={[
          ...(firstMeeting && group.rrule && group.start_local
            ? [{
                label: t.community.addToCalendar,
                icon: 'calendar-outline' as const,
                accessibilityLabel: t.community.addToCalendarA11y(group.name),
                onPress: () =>
                  void addGroupToCalendar({
                    id: group.id, name: group.name, location: placeText(group), timezone: group.timezone ?? 'America/Toronto',
                    rrule: group.rrule!, firstDate: firstMeeting, startLocal: group.start_local!, durationMin: group.duration_min,
                    description: group.description,
                  }),
              }]
            : []),
          {
            label: saved ? t.community.saved : t.community.save,
            icon: saved ? 'star' : 'star-outline',
            accessibilityLabel: saved ? t.community.unsaveA11y(group.name) : t.community.saveA11y(group.name),
            onPress: () => toggleGroup(group),
          },
          {
            label: t.community.share,
            icon: 'share-outline',
            accessibilityLabel: t.community.shareA11y(group.name),
            onPress: () => void shareLink(t.community.shareText(group.name, group.parish_name ?? group.location_name), `/group/${group.id}`),
          },
        ]}
      />

      <Text style={[type.heading, { color: c.text, fontFamily: font.bold }]}>{groupMeeting(group)}</Text>

      <AboutCard text={group.description} />
      <ChatCard url={group.chat_url} name={group.name} />
      <PlaceCard item={group} />
      <ContactCard item={group} title={group.name} />
      <WebsiteCard url={group.website} title={group.name} />

      {upcoming.length ? (
        <View style={{ gap: space.md }}>
          <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">{t.community.upcomingEvents}</Text>
          {/* No "Hosted by" here: this is the host's own page. */}
          {upcoming.map((e) => <EventCard key={e.id} event={{ ...e, group_name: null }} showParish={false} />)}
        </View>
      ) : null}

      {group.last_verified_at ? (
        <Text style={[type.small, { color: c.muted }]}>
          {t.community.confirmed(formatDate(new Date(group.last_verified_at).toLocaleDateString('en-CA')))}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  banner: { width: '100%', aspectRatio: 3, borderRadius: 16 },
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});
