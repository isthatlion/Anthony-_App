import Ionicons from '@expo/vector-icons/Ionicons';
import { SERVICE_LABELS, weeklySchedule } from '@parish/shared/display';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Banner, Button } from '@/components/ui';
import { fetchParish, submitCorrection, type ParishDetail, type ReportKind } from '@/lib/api';
import { radius, space, TAP, type, useColors } from '@/lib/theme';

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'wrong_time', label: 'A time is wrong' },
  { value: 'missing_time', label: 'A time is missing' },
  { value: 'cancelled', label: 'Something was cancelled' },
  { value: 'closed', label: 'The parish has closed or moved' },
  { value: 'other', label: 'Something else' },
];

/** One line per service, e.g. "Confession · Saturday 3:00–4:45 PM". */
function describe(s: ParishDetail['service'][number]): string {
  const [section] = weeklySchedule([
    {
      type: s.type, rrule: s.rrule, startLocal: s.start_local, durationMin: s.duration_min,
      language: s.language, notes: s.notes, isVigil: s.is_vigil, byAppointment: s.by_appointment,
      validFrom: s.valid_from, validUntil: s.valid_until,
    },
  ]);
  const rows = section?.rows ?? [];
  const when = rows.map((r) => (r.entries.length ? `${r.label} ${r.entries.map((e) => e.time).join(', ')}` : r.label)).join('; ');
  return `${SERVICE_LABELS[s.type]} · ${when}`;
}

export default function ReportScreen() {
  const c = useColors();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [parish, setParish] = useState<ParishDetail | null>(null);
  const [kind, setKind] = useState<ReportKind>('wrong_time');
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    fetchParish(slug)
      .then((r) => live && setParish(r.data))
      .catch(() => live && setError("We couldn't load this parish. Check your internet connection."));
    return () => {
      live = false;
    };
  }, [slug]);

  const services = useMemo(
    () => (parish?.service ?? []).slice().sort((a, b) => a.type.localeCompare(b.type) || (a.start_local ?? '').localeCompare(b.start_local ?? '')),
    [parish],
  );

  const submit = async () => {
    if (!parish) return;
    if (message.trim().length < 3) {
      setError('Please tell us what’s wrong, for example the correct time.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitCorrection({
        parishId: parish.id,
        kind,
        message: message.trim(),
        serviceId: kind === 'wrong_time' || kind === 'cancelled' ? serviceId : null,
        email: email.trim() || null,
      });
      setSent(true);
    } catch (e) {
      setError((e as Error).message || "We couldn't send your report. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: 'Thank you' }} />
        <Ionicons name="checkmark-circle" size={56} color={c.nowText} />
        <Text style={[type.heading, { color: c.text, textAlign: 'center' }]}>Thank you</Text>
        <Text style={[type.body, { color: c.muted, textAlign: 'center' }]}>
          We’ll check {parish?.name}’s bulletin and correct the times.
        </Text>
        <Button label="Back to the parish" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: 'Report a problem' }} />
        <Text style={[type.title, { color: c.text }]}>Report a problem</Text>
        {parish && <Text style={[type.body, { color: c.muted }]}>{parish.name}</Text>}

        <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">What’s wrong?</Text>
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          {KINDS.map((k) => {
            const selected = kind === k.value;
            return (
              <Pressable
                key={k.value}
                onPress={() => setKind(k.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.option, { borderColor: selected ? c.accent : c.border, backgroundColor: c.surface }]}
              >
                <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? c.accent : c.muted} />
                <Text style={[type.body, { color: c.text, flex: 1 }]}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {(kind === 'wrong_time' || kind === 'cancelled') && services.length > 0 && (
          <>
            <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">Which time? (optional)</Text>
            <View style={{ gap: space.sm }}>
              {services.map((s) => {
                const selected = serviceId === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setServiceId(selected ? null : s.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    style={[styles.option, { borderColor: selected ? c.accent : c.border, backgroundColor: c.surface }]}
                  >
                    <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={22} color={selected ? c.accent : c.muted} />
                    <Text style={[type.body, { color: c.text, flex: 1 }]}>{describe(s)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">Tell us more</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={1000}
          placeholder="For example: Saturday confession is now 3:30 to 4:30 PM (from this week's bulletin)."
          placeholderTextColor={c.muted}
          accessibilityLabel="Describe the problem"
          style={[type.body, styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />

        <Text style={[type.subheading, { color: c.text }]}>Your email (optional)</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder="Only if you’d like a reply"
          placeholderTextColor={c.muted}
          accessibilityLabel="Your email, optional"
          style={[type.body, styles.input, styles.single, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />
        <Text style={[type.small, { color: c.muted }]}>
          We only use it to reply about this report. No account needed, and your location isn’t sent.
        </Text>

        {error ? <Banner icon="alert-circle" text={error} /> : null}
        <Button label="Send report" icon="send" busy={busy} onPress={submit} disabled={!parish} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  pad: { padding: space.lg, paddingBottom: 48, gap: space.md },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TAP + 8,
    paddingHorizontal: space.md, paddingVertical: space.sm, borderWidth: 1.5, borderRadius: radius.md,
  },
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.md, minHeight: 120, textAlignVertical: 'top' },
  single: { minHeight: TAP + 4 },
});
