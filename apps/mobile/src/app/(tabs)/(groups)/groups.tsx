import type { ActivityKind } from '@parish/shared/community';
import { t } from '@parish/shared/strings';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupTile, KindChips } from '@/components/community';
import { LocationGate, LocationRow } from '@/components/LocationGate';
import { Banner, Loading } from '@/components/ui';
import { COMMUNITY_RADII_KM, fetchNearbyGroups, type CommunityGroup } from '@/lib/api';
import type { Origin } from '@/lib/location';
import { useDistance } from '@/lib/settings';
import { configError } from '@/lib/supabase';
import { space, type, useColors } from '@/lib/theme';

export default function GroupsScreen() {
  const [changing, setChanging] = useState(false);
  const c = useColors();
  if (configError) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
        <View style={styles.pad}><Banner icon="construct" text={configError} /></View>
      </SafeAreaView>
    );
  }
  return (
    <LocationGate changing={changing} onDoneChanging={() => setChanging(false)}>
      {(origin) => <GroupsView origin={origin} onChangeLocation={() => setChanging(true)} />}
    </LocationGate>
  );
}

function pairUp<T>(rows: T[]): (T | null)[] {
  return rows.length % 2 ? [...rows, null] : rows;
}

interface Result {
  key: string;
  rows: CommunityGroup[] | null;
  radiusKm: number;
  savedAt: number | null;
  error: string | null;
}

function GroupsView({ origin, onChangeLocation }: { origin: Origin; onChangeLocation: () => void }) {
  const c = useColors();
  const { radiusLabel } = useDistance();
  const [kind, setKind] = useState<ActivityKind | null>(null);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const requestKey = JSON.stringify([origin.lat, origin.lng, kind, tick]);
  const loading = result?.key !== requestKey;

  useEffect(() => {
    let live = true;
    fetchNearbyGroups(origin, kind)
      .then((r) => live && setResult({ key: requestKey, rows: r.data.rows, radiusKm: r.data.radiusKm, savedAt: r.savedAt, error: null }))
      .catch(() => live && setResult((cur) => ({
        key: requestKey, rows: cur?.rows ?? null, radiusKm: cur?.radiusKm ?? COMMUNITY_RADII_KM[0]!, savedAt: null, error: t.community.loadError,
      })));
    return () => {
      live = false;
    };
  }, [origin, kind, requestKey]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const rows = result?.rows ?? null;

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{t.community.groupsTitle}</Text>
        <LocationRow origin={origin} onChange={onChangeLocation} />
      </View>
      <Text style={[type.body, { color: c.muted }]}>{t.community.groupsIntro}</Text>
      <KindChips value={kind} onChange={setKind} />
      {result && !loading && result.rows?.length && result.radiusKm > COMMUNITY_RADII_KM[0]! ? (
        <Text style={[type.small, { color: c.muted }]}>{t.community.widened(radiusLabel(result.radiusKm))}</Text>
      ) : null}
      {result?.savedAt ? <Banner icon="cloud-offline-outline" text={t.community.offline} /> : null}
      {result?.error && !loading ? <Banner icon="alert-circle" text={result.error} /> : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        // Two columns; an odd last tile gets an empty partner so it keeps its width.
        data={loading && !rows ? [] : pairUp(rows ?? [])}
        keyExtractor={(g, i) => g?.id ?? `spacer-${i}`}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={[styles.pad, { gap: space.md }]}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <Loading style={{ marginTop: space.lg, alignSelf: 'center' }} />
          ) : result?.error ? undefined : (
            <Text style={[type.body, { color: c.muted, textAlign: 'center', marginTop: space.xl }]}>
              {kind ? t.community.noneOfKind : t.community.noGroups}
            </Text>
          )
        }
        renderItem={({ item }) => (item ? <GroupTile group={item} /> : <View style={{ flex: 1 }} />)}
        refreshControl={<RefreshControl refreshing={loading && !!rows} onRefresh={refresh} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
});
