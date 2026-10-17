import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { t } from '@parish/shared/strings';
import type { Origin } from '@/lib/location';
import { useDistance } from '@/lib/settings';
import { radius, space, type, useColors } from '@/lib/theme';
import { Button } from './ui';

export interface MapPin {
  key: string;
  slug: string;
  name: string;
  lat: number;
  lng: number;
  distance_m: number;
  subtitle: string;
}

/** Native map (Apple Maps on iOS, Google Maps on Android). See MapPane.web.tsx for web. */
export function MapPane({ origin, pins }: { origin: Origin; pins: MapPin[] }) {
  const c = useColors();
  const { distance } = useDistance();
  const [selected, setSelected] = useState<MapPin | null>(null);

  const region = useMemo(() => {
    const lats = [origin.lat, ...pins.map((p) => p.lat)];
    const lngs = [origin.lng, ...pins.map((p) => p.lng)];
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.3),
      longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.3),
    };
  }, [origin, pins]);

  return (
    <View style={styles.wrap}>
      <MapView style={StyleSheet.absoluteFill} initialRegion={region} showsUserLocation={origin.source === 'device'}>
        {pins.map((p) => (
          <Marker
            key={p.key}
            coordinate={{ latitude: p.lat, longitude: p.lng }}
            title={p.name}
            description={p.subtitle}
            pinColor={c.primary}
            onPress={() => setSelected(p)}
          />
        ))}
      </MapView>
      {selected && (
        <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[type.subheading, { color: c.text }]}>{selected.name}</Text>
          <Text style={[type.small, { color: c.muted }]}>
            {distance(selected.distance_m)} · {selected.subtitle}
          </Text>
          <Button
            label={t.common.viewParish}
            icon="chevron-forward"
            compact
            onPress={() => router.push({ pathname: '/parish/[slug]', params: { slug: selected.slug } })}
          />
        </View>
      )}
    </View>
  );
}

export function SmallMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  return (
    <View style={styles.small} accessibilityLabel={t.parishes.mapA11y(name)}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
        scrollEnabled={false}
        zoomEnabled={false}
        pitchEnabled={false}
        rotateEnabled={false}
      >
        <Marker coordinate={{ latitude: lat, longitude: lng }} title={name} />
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 420, borderRadius: radius.lg, overflow: 'hidden' },
  sheet: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.md,
    padding: space.lg,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  small: { height: 160, borderRadius: radius.lg, overflow: 'hidden' },
});
