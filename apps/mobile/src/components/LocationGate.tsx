import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOrigin, type Origin } from '@/lib/location';
import { space, type, useColors } from '@/lib/theme';
import { LocationPicker } from './LocationPicker';
import { Button } from './ui';

/**
 * Shows the location picker until a location is chosen (or while changing it), otherwise
 * renders children with the chosen origin.
 */
export function LocationGate({
  changing,
  onDoneChanging,
  children,
}: {
  changing: boolean;
  onDoneChanging: () => void;
  children: (origin: Origin) => ReactNode;
}) {
  const c = useColors();
  const { origin, loaded } = useOrigin();

  if (!loaded) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!origin || changing) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
        <ScrollView contentContainerStyle={[styles.pad, { gap: space.xl, paddingTop: space.xxl }]} keyboardShouldPersistTaps="handled">
          <View style={{ gap: space.sm }}>
            <Text style={[type.title, { color: c.text }]}>
              {origin ? 'Change location' : 'Find Mass, Confession and Adoration near you'}
            </Text>
            <Text style={[type.body, { color: c.muted }]}>
              Use where you are now, or enter any address. Your location stays on your phone.
            </Text>
          </View>
          <LocationPicker onDone={onDoneChanging} />
          {origin ? <Button label="Cancel" variant="quiet" onPress={onDoneChanging} /> : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return <>{children(origin)}</>;
}

/** "Near Toronto City Hall · Change" */
export function LocationRow({ origin, onChange }: { origin: Origin; onChange: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onChange}
      accessibilityRole="button"
      accessibilityLabel={`Showing results near ${origin.label}. Change location`}
      style={styles.locRow}
    >
      <Ionicons name={origin.source === 'device' ? 'navigate' : 'location'} size={16} color={c.accent} />
      <Text style={[type.small, { color: c.accent, fontWeight: '600' }]}>Near {origin.label} · Change</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40 },
});
