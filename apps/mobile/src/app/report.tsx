import Ionicons from '@expo/vector-icons/Ionicons';
import { SERVICE_LABELS, weeklySchedule } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Banner, Button } from '@/components/ui';
import { fetchParish, submitCorrection, type ParishDetail, type ReportKind } from '@/lib/api';
import { radius, space, TAP, type, useColors } from '@/lib/theme';

const KINDS: { value: ReportKind; label: string }[] = (['wrong_time', 'missing_time', 'cancelled', 'closed', 'other'] as const).map(
  (value) => ({ value, label: t.report.kinds[value] }),
);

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
      .catch(() => live && setError(t.errors.loadParish));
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
      setError(t.report.tooShort);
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
      setError((e as Error).message || t.errors.sendReport);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: t.report.thanksTitle }} />
        <Ionicons name="checkmark-circle" size={56} color={c.success} />
        <Text style={[type.heading, { color: c.text, textAlign: 'center' }]}>{t.report.thanksTitle}</Text>
        <Text style={[type.body, { color: c.muted, textAlign: 'center' }]}>
          {t.report.thanksBody(parish?.name ?? '')}
        </Text>
        <Button label={t.report.back} onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: t.report.title }} />
        <Text style={[type.title, { color: c.text }]}>{t.report.title}</Text>
        {parish && <Text style={[type.body, { color: c.muted }]}>{parish.name}</Text>}

        <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">{t.report.whatsWrong}</Text>
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          {KINDS.map((k) => {
            const selected = kind === k.value;
            return (
              <Pressable
                key={k.value}
                onPress={() => setKind(k.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.option, { borderColor: selected ? c.primary : c.border, backgroundColor: c.surface }]}
              >
                <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? c.primary : c.muted} />
                <Text style={[type.body, { color: c.text, flex: 1 }]}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {(kind === 'wrong_time' || kind === 'cancelled') && services.length > 0 && (
          <>
            <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">{t.report.whichTime}</Text>
            <View style={{ gap: space.sm }}>
              {services.map((s) => {
                const selected = serviceId === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setServiceId(selected ? null : s.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    style={[styles.option, { borderColor: selected ? c.primary : c.border, backgroundColor: c.surface }]}
                  >
                    <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={22} color={selected ? c.primary : c.muted} />
                    <Text style={[type.body, { color: c.text, flex: 1 }]}>{describe(s)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">{t.report.tellUs}</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={1000}
          placeholder={t.report.placeholder}
          placeholderTextColor={c.muted}
          accessibilityLabel={t.report.describeA11y}
          style={[type.body, styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />

        <Text style={[type.subheading, { color: c.text }]}>{t.report.email}</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder={t.report.emailPlaceholder}
          placeholderTextColor={c.muted}
          accessibilityLabel={t.report.emailA11y}
          style={[type.body, styles.input, styles.single, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />
        <Text style={[type.small, { color: c.muted }]}>
          {t.report.emailNote}
        </Text>

        {error ? <Banner icon="alert-circle" text={error} /> : null}
        <Button label={t.report.send} icon="send" busy={busy} onPress={submit} disabled={!parish} />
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
