import Ionicons from '@expo/vector-icons/Ionicons';
import { deviceLocalDate, trustBadge, type SourceType, type VerificationState } from '@parish/shared/display';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '@parish/shared/strings';
import { openWebsite } from '@/lib/links';
import { font, type, useColors } from '@/lib/theme';

/** "Verified from this week's bulletin · Source" — shown on every listing. */
export function TrustBadge({
  state,
  sourceType,
  sourceDate,
  verifiedAt,
  sourceUrl,
  now,
}: {
  state: VerificationState;
  sourceType: string | null;
  sourceDate: string | null;
  verifiedAt: string | null;
  sourceUrl?: string | null;
  now: Date;
}) {
  const c = useColors();
  const badge = trustBadge(
    { state, sourceType: sourceType as SourceType | null, sourceDate, verifiedAt },
    deviceLocalDate(now),
  );
  const color = badge.tone === 'warning' ? c.warningText : badge.tone === 'good' ? c.success : c.muted;
  const icon = badge.tone === 'warning' ? 'alert-circle-outline' : badge.tone === 'good' ? 'shield-checkmark-outline' : 'checkmark-circle-outline';
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={color} style={styles.icon} />
      <Text style={[type.small, { color, flex: 1 }]}>
        {badge.text}
        {sourceUrl ? (
          <Text
            onPress={() => openWebsite(sourceUrl)}
            accessibilityRole="link"
            accessibilityLabel={t.trust.openSource}
            style={{ color: c.primary, fontFamily: font.bold }}
          >
            {`  ${t.trust.source} ↗`}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  icon: { marginTop: 2 },
});
