import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useOrigin } from '@/lib/location';
import { radius, space, TAP, type, useColors } from '@/lib/theme';
import { Banner, Button } from './ui';

/** "Use my location" or a typed postal code/address. Location is requested only on tap. */
export function LocationPicker({ onDone }: { onDone?: () => void }) {
  const c = useColors();
  const { locateMe, search, busy, error } = useOrigin();
  const [query, setQuery] = useState('');

  const submit = async () => {
    if (await search(query)) onDone?.();
  };

  return (
    <View style={{ gap: space.md }}>
      <Button
        label="Use my location"
        icon="locate"
        busy={busy}
        onPress={async () => {
          if (await locateMe()) onDone?.();
        }}
      />
      <View style={styles.orRow}>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
        <Text style={[type.small, { color: c.muted }]}>or</Text>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
      </View>
      <View style={[styles.inputRow, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="search" size={20} color={c.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Postal code, e.g. M5B 1X5"
          placeholderTextColor={c.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={submit}
          accessibilityLabel="Postal code or address"
          style={[type.body, styles.input, { color: c.text }]}
        />
      </View>
      <Button label="Search" variant="secondary" onPress={submit} disabled={!query.trim() || busy} />
      {error ? <Banner icon="information-circle" text={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  orRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: TAP + 4,
  },
  input: { flex: 1, paddingVertical: space.sm },
});
