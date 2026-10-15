import { PLACES_ATTRIBUTION } from '@parish/shared/places';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchCoverage, type Coverage } from '@/lib/api';
import { SafeAreaView } from 'react-native-safe-area-context';
import { space, type, useColors } from '@/lib/theme';

function Section({ title, children }: { title: string; children: string }) {
  const c = useColors();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={[type.subheading, { color: c.text }]} accessibilityRole="header">{title}</Text>
      <Text style={[type.body, { color: c.muted }]}>{children}</Text>
    </View>
  );
}

export default function AboutScreen() {
  const c = useColors();
  const [coverage, setCoverage] = useState<Coverage[] | null>(null);
  useEffect(() => {
    fetchCoverage().then((r) => setCoverage(r.data)).catch(() => {});
  }, []);
  const coverageText = coverage?.length
    ? `Parish Finder currently covers ${coverage.map((d) => `${d.name} (${d.parishes} ${d.parishes === 1 ? 'parish' : 'parishes'})`).join(', ')}. More dioceses are being added.`
    : 'Parish Finder is adding dioceses one at a time.';
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: space.xl }]}>
        <Text style={[type.title, { color: c.text }]}>About</Text>
        <Section title="Where the times come from">
          Every time comes from the parish’s own website or weekly bulletin, or from the Archdiocese of Toronto. Each
          parish page links to its sources and shows when the times were last confirmed.
        </Section>
        <Section title="Please confirm before you go">
          Parishes change their schedules for holy days, holidays and the summer. When a time hasn’t been confirmed
          recently, we say so. If a parish doesn’t publish a time online, tap “Call to confirm”.
        </Section>
        <Section title="Your privacy">
          Your location is used only on your phone to find nearby parishes. It is rounded to about 100 metres and is
          never stored on our servers. Postal codes and neighbourhoods are looked up on your phone. Saved parishes are kept on this phone only. There is no account.
        </Section>
        <Section title="Coverage">{coverageText}</Section>
        <Text style={[type.small, { color: c.muted }]}>{PLACES_ATTRIBUTION}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
});
