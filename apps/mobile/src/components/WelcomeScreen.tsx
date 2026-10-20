import { t } from '@parish/shared/strings';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, Text } from 'react-native';
import { font, space, type, useColors } from '@/lib/theme';

const SHOW_MS = 2000;
const FADE_MS = 400;

/**
 * A brief welcome over the app: the lily, "Anthony", the tagline and a short prayer.
 * Fades away after about two seconds; a tap skips it. No fades when Reduce Motion is on.
 */
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const c = useColors();
  const [opacity] = useState(() => new Animated.Value(1));
  const done = useRef(false);

  const finish = (fade: boolean) => {
    if (done.current) return;
    done.current = true;
    if (!fade) return onDone();
    Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => onDone());
  };

  useEffect(() => {
    let reduceMotion = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((r) => (reduceMotion = r));
    const timer = setTimeout(() => finish(!reduceMotion), SHOW_MS);
    return () => clearTimeout(timer);
    // finish only reads refs; run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { backgroundColor: c.background, opacity }]}>
      <Pressable
        style={styles.center}
        onPress={() => finish(false)}
        accessibilityRole="button"
        accessibilityLabel={`${t.app.name}. ${t.app.tagline} ${t.welcome.prayer}`}
        accessibilityHint={t.welcome.skipHint}
      >
        <Image source={require('../../assets/icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />
        <Text style={[type.title, styles.name, { color: c.primary }]}>{t.app.name}</Text>
        <Text style={[type.body, { color: c.text, fontFamily: font.bold, textAlign: 'center' }]}>{t.app.tagline}</Text>
        <Text style={[type.body, styles.prayer, { color: c.muted }]}>{t.welcome.prayer}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm },
  icon: { width: 112, height: 112, borderRadius: 26, marginBottom: space.md },
  name: { fontSize: 40, lineHeight: 48 },
  prayer: { fontStyle: 'italic', marginTop: space.lg, textAlign: 'center' },
});
