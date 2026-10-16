import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@parish/shared/strings';
import { useOrigin, type Origin } from '@/lib/location';
import { font, space, type, useColors } from '@/lib/theme';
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
            {origin ? null : (
              <Text style={[type.subheading, { color: c.primary, fontFamily: font.serif }]}>{t.app.name}</Text>
            )}
            <Text style={[type.title, { color: c.text }]} accessibilityRole="header">
              {origin ? t.location.changeTitle : t.location.welcomeTitle}
            </Text>
            <Text style={[type.body, { color: c.muted }]}>{origin ? t.location.changeBody : t.location.welcomeBody}</Text>
          </View>
          <LocationPicker onDone={onDoneChanging} />
          {origin ? <Button label={t.common.cancel} variant="quiet" onPress={onDoneChanging} /> : null}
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
      accessibilityLabel={t.common.nearA11y(origin.label)}
      style={styles.locRow}
    >
      <Ionicons name={origin.source === 'device' ? 'navigate' : 'location'} size={16} color={c.primary} />
      <Text style={[type.small, { color: c.primary, fontFamily: font.bold }]}>{t.common.near(origin.label)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40 },
});
