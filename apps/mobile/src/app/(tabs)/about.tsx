import { t } from '@parish/shared/strings';
import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchCoverage, type Coverage } from '@/lib/api';
import { SafeAreaView } from 'react-native-safe-area-context';
import { font, space, type, useColors } from '@/lib/theme';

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
    ? t.about.coverage(coverage.map((d) => t.about.coverageItem(d.name, d.parishes)).join(', '))
    : t.about.coverageEmpty;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: space.xl }]}>
        <View style={styles.brand}>
          <Image source={require('../../../assets/icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.title, { color: c.primary }]} accessibilityRole="header">{t.app.name}</Text>
            <Text style={[type.body, { color: c.text, fontFamily: font.bold }]}>{t.app.tagline}</Text>
          </View>
        </View>
        <Text style={[type.body, { color: c.muted }]}>{t.app.namesake}</Text>
        <View style={[styles.rule, { backgroundColor: c.highlight }]} />
        <Section title={t.about.sourcesTitle}>{t.about.sourcesBody}</Section>
        <Section title={t.about.confirmTitle}>{t.about.confirmBody}</Section>
        <Section title={t.about.privacyTitle}>{t.about.privacyBody}</Section>
        <Section title={t.about.coverageTitle}>{coverageText}</Section>
        <Text style={[type.small, { color: c.muted }]}>{t.placesAttribution}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  icon: { width: 72, height: 72, borderRadius: 16 },
  rule: { height: 2, width: 48, borderRadius: 1 },
});
