import Ionicons from '@expo/vector-icons/Ionicons';
import { SERVICE_LABELS, describeWhen, serviceNoun, showsRange } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import type { ServiceType } from '@parish/shared/types';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChangesCard } from '@/components/ChangesCard';
import { Banner, Button, Card, Chip, IconButton } from '@/components/ui';
import { acknowledgeChanges, checkSavedChanges, type ParishChanges } from '@/lib/changes';
import { fetchNextForParishes, type FavouriteNext } from '@/lib/api';
import { useFavourites } from '@/lib/favourites';
import { callParish, openDirections } from '@/lib/links';
import { font, space, type, useColors } from '@/lib/theme';

const TYPES: ServiceType[] = ['MASS', 'CONFESSION', 'ADORATION'];

export default function FavouritesScreen() {
  const c = useColors();
  const { favourites, toggle } = useFavourites();
  const [serviceType, setServiceType] = useState<ServiceType | null>(null);
  const [next, setNext] = useState<Record<string, FavouriteNext>>({});
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [changes, setChanges] = useState<ParishChanges[]>([]);

  useFocusEffect(
    useCallback(() => {
      const ids = favourites.map((f) => f.id);
      // Also loads every saved parish (keeping it available offline) and finds schedule changes.
      void checkSavedChanges(favourites).then(setChanges);
      fetchNextForParishes(ids, serviceType)
        .then((r) => {
          setNext(Object.fromEntries(r.data.map((n) => [n.parish_id, n])));
          setOffline(!!r.savedAt);
          setNow(new Date());
        })
        .catch(() => setOffline(true));
    }, [favourites, serviceType]),
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={favourites}
        keyExtractor={(f) => f.slug}
        contentContainerStyle={[styles.pad, { gap: space.md }]}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingBottom: space.sm }}>
            <Text style={[type.title, { color: c.text }]}>{t.saved.title}</Text>
            <ChangesCard
              changes={changes}
              onAcknowledge={(ch) => {
                void acknowledgeChanges(ch);
                setChanges((cur) => cur.filter((x) => x.slug !== ch.slug));
              }}
            />
            {favourites.length ? (
              <View style={styles.chips}>
                <Chip label={t.saved.anything} selected={!serviceType} onPress={() => setServiceType(null)} />
                {TYPES.map((st) => (
                  <Chip key={st} label={SERVICE_LABELS[st]} selected={serviceType === st} onPress={() => setServiceType(st)} />
                ))}
              </View>
            ) : null}
            {offline ? <Banner icon="cloud-offline-outline" text={t.offline.mayBeOutOfDate} /> : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ gap: space.md, alignItems: 'center', marginTop: space.xl }}>
            <Ionicons name="star-outline" size={40} color={c.muted} />
            <Text style={[type.body, { color: c.muted, textAlign: 'center' }]}>
              {t.saved.empty}
            </Text>
          </View>
        }
        renderItem={({ item: f }) => {
          const n = next[f.id];
          const w = n
            ? describeWhen(
                { startsAt: n.starts_at, endsAt: n.ends_at, localDate: n.local_date, localStart: n.local_start, localEnd: n.local_end, showRange: showsRange(n.type) },
                now,
              )
            : null;
          return (
            <Card
              onPress={() => router.push({ pathname: '/parish/[slug]', params: { slug: f.slug } })}
              accessibilityLabel={f.name}
              aside={<IconButton icon="star" color={c.highlightText} accessibilityLabel={t.common.unsaveParish(f.name)} onPress={() => toggle(f)} />}
              footer={
                <View style={styles.actions}>
                  <Button label={t.common.directions} icon="navigate" variant="secondary" compact style={{ flex: 1 }} onPress={() => openDirections(f.lat, f.lng, f.name)} />
                  {f.phone ? (
                    <Button label={t.common.call} icon="call" variant="secondary" compact style={{ flex: 1 }} onPress={() => callParish(f.phone!, f.name)} />
                  ) : null}
                </View>
              }
            >
              <View style={{ gap: 2 }}>
                <Text style={[type.subheading, { color: c.text }]}>{f.name}</Text>
                <Text style={[type.small, { color: c.muted }]}>{f.address_line}, {f.city}</Text>
              </View>
              <Text style={[type.body, { color: c.text }]}>
                {w && n ? (
                  <>
                    <Text style={{ color: c.muted }}>{t.saved.nextLabel(serviceNoun(n.type))}</Text>
                    <Text style={{ fontFamily: font.bold }}>{w.day} · {w.time}</Text>
                  </>
                ) : (
                  <Text style={{ color: c.muted }}>
                    {t.saved.none(serviceType ? serviceNoun(serviceType) : t.service.anyService)}
                  </Text>
                )}
              </Text>
            </Card>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
});
