import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '@parish/shared/strings';
import { suggestAddresses, suggestPlaces, useOrigin, type AddressSuggestion } from '@/lib/location';
import { radius, space, TAP, type, useColors } from '@/lib/theme';
import { Banner, Button } from './ui';

/**
 * Two ways to choose where to search from:
 *  - "Use my current location" (permission is asked only when tapped), or
 *  - a typed street address, postal code or neighbourhood, with suggestions as you type:
 *    addresses (with their town, so "100 Main Street" in two towns can be told apart) and
 *    the on-device postal areas and neighbourhoods.
 */
export function LocationPicker({ onDone }: { onDone?: () => void }) {
  const c = useColors();
  const { origin, locateMe, search, choosePlace, chooseAddress, busy, error, clearError } = useOrigin();
  const [query, setQuery] = useState('');
  const suggestions = useMemo(() => (query.trim().length >= 3 ? suggestPlaces(query, origin) : []), [query, origin]);
  const [addresses, setAddresses] = useState<{ for: string; list: AddressSuggestion[] }>({ for: '', list: [] });
  const [mustChoose, setMustChoose] = useState(false);

  // Addresses as you type, after a short pause (and never for a postal code, found on the phone).
  useEffect(() => {
    const q = query.trim();
    setMustChoose(false);
    if (q.length < 4 || (suggestions.length === 1 && suggestions[0]!.fsas.length === 1 && /^[a-z]\d[a-z]/i.test(q))) {
      setAddresses({ for: '', list: [] });
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      void suggestAddresses(q, origin ?? { lat: 43.7, lng: -79.4 }, ctrl.signal).then((list) => {
        if (!ctrl.signal.aborted) setAddresses({ for: q, list });
      });
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, origin, suggestions]);
  const addressList = addresses.for === query.trim() ? addresses.list : [];
  // A street address shows addresses first; a name ("Riverdale") shows neighbourhoods first.
  const addressesFirst = /\d/.test(query) && !/^[a-z]\d[a-z]/i.test(query.trim());

  const submit = async () => {
    // With several different places offered, ask which one rather than guess.
    const places = new Set(addressList.map((a) => a.detail));
    if (addressesFirst && addressList.length === 1) {
      if (await chooseAddress(addressList[0]!)) onDone?.();
      return;
    }
    if (addressesFirst && places.size > 1) {
      setMustChoose(true);
      return;
    }
    if (await search(query)) onDone?.();
  };

  const addressItems = addressList.map((a, i) => (
    <Pressable
      key={`a-${a.label}-${a.detail}-${i}`}
      onPress={async () => {
        if (await chooseAddress(a)) onDone?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={t.location.searchNear(`${a.label}, ${a.detail}`)}
      style={({ pressed }) => [styles.suggestion, { opacity: pressed ? 0.6 : 1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}
    >
      <Ionicons name="home-outline" size={20} color={c.primary} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: c.text }]}>{a.label}</Text>
        {a.detail ? <Text style={[type.small, { color: c.muted }]}>{a.detail}</Text> : null}
      </View>
    </Pressable>
  ));

  return (
    <View style={{ gap: space.md }}>
      <Button
        label={t.location.useMine}
        icon="locate"
        busy={busy}
        onPress={async () => {
          if (await locateMe()) onDone?.();
        }}
      />
      <View style={styles.orRow}>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
        <Text style={[type.small, { color: c.muted }]}>{t.location.or}</Text>
        <View style={[styles.rule, { backgroundColor: c.border }]} />
      </View>

      <View style={{ gap: space.xs }}>
        <View style={[styles.inputRow, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="search" size={20} color={c.muted} />
          <TextInput
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              if (error) clearError();
            }}
            placeholder={t.location.placeholder}
            placeholderTextColor={c.muted}
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="street-address"
            textContentType="fullStreetAddress"
            returnKeyType="search"
            onSubmitEditing={submit}
            accessibilityLabel={t.location.inputLabel}
            accessibilityHint={t.location.inputHint}
            style={[type.body, styles.input, { color: c.text }]}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={t.common.clear} hitSlop={10}>
              <Ionicons name="close-circle" size={22} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
        <Text style={[type.small, { color: c.muted }]}>{t.location.example}</Text>
      </View>

      {mustChoose ? <Banner icon="information-circle" text={t.location.chooseOne} /> : null}
      {suggestions.length || addressList.length ? (
        <View style={[styles.suggestions, { backgroundColor: c.surface, borderColor: c.border }]} accessibilityLabel={t.location.suggestions}>
          {addressesFirst ? addressItems : null}
          {suggestions.map((p, i) => (
            <Pressable
              key={`${p.label}-${i}`}
              onPress={async () => {
                if (await choosePlace(p)) onDone?.();
              }}
              accessibilityRole="button"
              accessibilityLabel={t.location.searchNear(p.label)}
              style={({ pressed }) => [
                styles.suggestion,
                (i > 0 || (addressesFirst && addressList.length > 0)) && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="location-outline" size={20} color={c.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { color: c.text }]}>{p.label}</Text>
                <Text style={[type.small, { color: c.muted }]}>
                  {p.fsas.length === 1 ? t.location.postalArea(p.fsas[0]!) : t.location.postalAreas(p.fsas.length)} · {p.province}
                </Text>
              </View>
            </Pressable>
          ))}
          {addressesFirst ? null : addressItems}
          {addressList.length ? (
            <Text style={[type.small, styles.attribution, { color: c.muted, borderTopColor: c.border }]}>{t.location.addressesAttribution}</Text>
          ) : null}
        </View>
      ) : null}

      <Button label={t.common.search} variant="secondary" onPress={submit} disabled={!query.trim() || busy} />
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
  suggestions: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  attribution: { paddingHorizontal: space.md, paddingVertical: space.xs, borderTopWidth: StyleSheet.hairlineWidth },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, minHeight: 60, paddingVertical: space.sm },
});
