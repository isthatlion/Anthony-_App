import Ionicons from '@expo/vector-icons/Ionicons';
import { t } from '@parish/shared/strings';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { font, radius, space, TAP, type, useColors } from '@/lib/theme';

/** Questions people ask, each opening to its answer. */
export default function FaqScreen() {
  const c = useColors();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={[styles.pad, { gap: space.sm }]}>
      {t.faq.items.map((item, i) => {
        const expanded = open === i;
        return (
          <View key={item.q} style={[styles.item, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Pressable
              onPress={() => setOpen(expanded ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              style={({ pressed }) => [styles.question, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[type.body, { color: c.text, fontFamily: font.bold, flex: 1 }]}>{item.q}</Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={c.muted} />
            </Pressable>
            {expanded ? <Text style={[type.body, { color: c.muted }]}>{item.a}</Text> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: space.xxl },
  item: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg, paddingBottom: space.md },
  question: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TAP + 8, paddingTop: space.md },
});
