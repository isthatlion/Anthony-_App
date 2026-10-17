import Ionicons from '@expo/vector-icons/Ionicons';
import { t } from '@parish/shared/strings';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { space, type, useColors } from '@/lib/theme';

/** Placeholder until sign-in exists: says plainly that there is no account yet, and why that's fine. */
export default function AccountScreen() {
  const c = useColors();
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.pad}>
      <View style={[styles.icon, { backgroundColor: c.primarySoft }]}>
        <Ionicons name="person-circle-outline" size={44} color={c.primary} />
      </View>
      <Text style={[type.heading, { color: c.text, textAlign: 'center' }]} accessibilityRole="header">{t.account.heading}</Text>
      <Text style={[type.body, { color: c.muted }]}>{t.account.body}</Text>
      <Text style={[type.body, { color: c.muted }]}>{t.account.later}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.xl, gap: space.lg, alignItems: 'stretch' },
  icon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
});
