import { t } from '@parish/shared/strings';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MenuGroup, MenuRow } from '@/components/menu';
import { useFavourites } from '@/lib/favourites';
import { useSavedCommunity } from '@/lib/savedCommunity';
import { space, type, useColors } from '@/lib/theme';

/** Account, help, settings and about, one tap away. */
export default function MoreScreen() {
  const c = useColors();
  const { favourites } = useFavourites();
  const { groups, events } = useSavedCommunity();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: space.xl }]}>
        <Text style={[type.title, { color: c.text }]} accessibilityRole="header">{t.more.title}</Text>

        <MenuGroup>
          <MenuRow first icon="star-outline" label={t.more.saved} detail={t.more.savedHint(favourites.length + groups.length + events.length)} onPress={() => router.push('/favourites')} />
        </MenuGroup>

        <MenuGroup>
          <MenuRow first icon="person-circle-outline" label={t.more.account} detail={t.more.accountHint} onPress={() => router.push('/account')} />
        </MenuGroup>

        <MenuGroup title={t.more.settingsGroup}>
          <MenuRow first icon="settings-outline" label={t.more.settings} onPress={() => router.push('/settings')} />
        </MenuGroup>

        <MenuGroup title={t.more.help}>
          <MenuRow first icon="help-circle-outline" label={t.more.faq} onPress={() => router.push('/faq')} />
        </MenuGroup>

        <MenuGroup title={t.more.aboutGroup}>
          <MenuRow first icon="information-circle-outline" label={t.more.about} onPress={() => router.push('/about')} />
        </MenuGroup>

        <Text style={[type.small, { color: c.muted, textAlign: 'center' }]}>
          {t.more.version(Constants.expoConfig?.version ?? '')}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg, paddingBottom: space.xxl },
});
