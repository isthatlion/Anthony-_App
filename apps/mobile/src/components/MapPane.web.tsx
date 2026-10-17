// Web map: Leaflet with OpenStreetMap tiles (react-native-maps has no web version).
// Same props and behaviour as MapPane.tsx: tap a pin to see the parish, then open it.
import 'leaflet/dist/leaflet.css';
import { t } from '@parish/shared/strings';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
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

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function MapPane({ origin, pins }: { origin: Origin; pins: MapPin[] }) {
  const c = useColors();
  const { distance } = useDistance();
  const [selected, setSelected] = useState<MapPin | null>(null);

  // Fit the search point and every pin; a little padding so edge pins aren't clipped.
  const bounds = useMemo(() => {
    const lats = [origin.lat, ...pins.map((p) => p.lat)];
    const lngs = [origin.lng, ...pins.map((p) => p.lng)];
    const pad = 0.004;
    return [
      [Math.min(...lats) - pad, Math.min(...lngs) - pad],
      [Math.max(...lats) + pad, Math.max(...lngs) + pad],
    ] as [[number, number], [number, number]];
  }, [origin, pins]);

  return (
    <View style={styles.wrap}>
      <MapContainer bounds={bounds} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer url={TILES} attribution={t.parishes.mapAttribution} />
        <CircleMarker
          center={[origin.lat, origin.lng]}
          radius={7}
          pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: c.accentText, fillOpacity: 1 }}
        >
          <Tooltip>{t.parishes.youAreHere}</Tooltip>
        </CircleMarker>
        {pins.map((p) => (
          <CircleMarker
            key={p.key}
            center={[p.lat, p.lng]}
            radius={selected?.key === p.key ? 12 : 9}
            pathOptions={{ color: '#FFFFFF', weight: 2, fillColor: c.primary, fillOpacity: 0.95 }}
            eventHandlers={{ click: () => setSelected(p) }}
          >
            <Tooltip>{p.name}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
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

/** A small fixed map on the parish page. */
export function SmallMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const c = useColors();
  return (
    <View style={styles.small} accessibilityLabel={t.parishes.mapA11y(name)}>
      <MapContainer
        center={[lat, lng]}
        zoom={16}
        style={{ height: '100%', width: '100%' }}
        dragging={false}
        zoomControl={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        keyboard={false}
      >
        <TileLayer url={TILES} attribution={t.parishes.mapAttribution} />
        <CircleMarker center={[lat, lng]} radius={10} pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: c.primary, fillOpacity: 1 }} />
      </MapContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 420, borderRadius: radius.lg, overflow: 'hidden' },
  // Above Leaflet's own layers (which go up to z-index 1000).
  sheet: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.md,
    padding: space.lg,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 1001,
  },
  small: { height: 160, borderRadius: radius.lg, overflow: 'hidden' },
});
