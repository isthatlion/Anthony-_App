// react-native-maps has no web implementation. The web build exists only for quick
// previews during development, so maps are replaced by a plain note.
import { StyleSheet, Text, View } from 'react-native';
import { t } from '@parish/shared/strings';
import type { Origin } from '@/lib/location';
import { radius, space, type, useColors } from '@/lib/theme';
import type { MapPin } from './MapPane';

export type { MapPin };

export function MapPane({ pins }: { origin: Origin; pins: MapPin[] }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.surfaceAlt }]}>
      <Text style={[type.body, { color: c.muted, textAlign: 'center' }]}>
        {t.parishes.mapWebOnly(pins.length)}
      </Text>
    </View>
  );
}

export function SmallMap(_: { lat: number; lng: number; name: string }) {
  return null;
}

const styles = StyleSheet.create({
  box: { minHeight: 200, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
