import { languageName } from '@parish/shared/display';
import { t } from '@parish/shared/strings';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { MenuGroup, MenuRow } from '@/components/menu';
import { Banner, Segmented } from '@/components/ui';
import { confirmAction } from '@/lib/confirm';
import { useFavourites } from '@/lib/favourites';
import { useSavedCommunity } from '@/lib/savedCommunity';
import { useOrigin } from '@/lib/location';
import { useSettings, type SearchWindow, type Settings } from '@/lib/settings';
import { removeKeysWithPrefix } from '@/lib/storage';
import { space, useColors } from '@/lib/theme';

const WINDOWS: (SearchWindow | null)[] = [null, 'now', '2h', 'today', 'week'];

/** Appearance, default search, units, and clearing what's stored on this phone. */
export default function SettingsScreen() {
  const c = useColors();
  const { settings, update } = useSettings();
  const { origin, forget } = useOrigin();
  const { favourites, clearAll } = useFavourites();
  const savedCommunity = useSavedCommunity();
  const savedCount = favourites.length + savedCommunity.groups.length + savedCommunity.events.length;
  const [showLanguages, setShowLanguages] = useState(false);
  const [done, setDone] = useState(false);

  const languages = useMemo(
    () => Object.keys(t.languages).sort((a, b) => languageName(a).localeCompare(languageName(b))),
    [],
  );
  const finished = () => setDone(true);

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={[styles.pad, { gap: space.xl }]}>
      <MenuGroup title={t.settings.appearance} hint={settings.appearance === 'system' ? t.settings.appearanceHint : undefined}>
        <View style={styles.inset}>
          <Segmented<Settings['appearance']>
            value={settings.appearance}
            onChange={(appearance) => update({ appearance })}
            options={[
              { value: 'system', label: t.settings.appearanceSystem, icon: 'phone-portrait-outline' },
              { value: 'light', label: t.settings.appearanceLight, icon: 'sunny-outline' },
              { value: 'dark', label: t.settings.appearanceDark, icon: 'moon-outline' },
            ]}
          />
        </View>
      </MenuGroup>

      <MenuGroup title={`${t.settings.search} · ${t.settings.window}`} hint={settings.defaultWindow ? undefined : t.settings.windowAutoHint}>
        {WINDOWS.map((w, i) => (
          <MenuRow
            key={w ?? 'auto'}
            first={i === 0}
            label={w ? t.results.windows[w] : t.settings.windowAuto}
            selected={settings.defaultWindow === w}
            onPress={() => update({ defaultWindow: w })}
          />
        ))}
      </MenuGroup>

      <MenuGroup title={t.settings.language} hint={t.settings.languageHint}>
        <MenuRow
          first
          icon="language"
          label={settings.language ? languageName(settings.language) : t.common.anyLanguage}
          onPress={() => setShowLanguages((s) => !s)}
        />
        {showLanguages
          ? [null, ...languages].map((l) => (
              <MenuRow
                key={l ?? 'any'}
                label={l ? languageName(l) : t.common.anyLanguage}
                selected={settings.language === l}
                onPress={() => {
                  update({ language: l });
                  setShowLanguages(false);
                }}
              />
            ))
          : null}
      </MenuGroup>

      <MenuGroup title={t.settings.units}>
        <View style={styles.inset}>
          <Segmented<Settings['units']>
            value={settings.units}
            onChange={(units) => update({ units })}
            options={[
              { value: 'km', label: t.settings.km },
              { value: 'mi', label: t.settings.mi },
            ]}
          />
        </View>
      </MenuGroup>

      <MenuGroup title={t.settings.data} hint={t.settings.dataHint}>
        {origin ? (
          <MenuRow
            first
            icon="location-outline"
            label={t.settings.forgetLocation}
            detail={origin.label}
            destructive
            onPress={() => confirmAction(t.settings.forgetLocation, t.settings.forgetLocationConfirm, () => { forget(); finished(); })}
          />
        ) : null}
        {savedCount ? (
          <MenuRow
            first={!origin}
            icon="star-outline"
            label={t.settings.clearSaved}
            detail={String(savedCount)}
            destructive
            onPress={() => confirmAction(t.settings.clearSaved, t.settings.clearSavedConfirm(savedCount), () => { clearAll(); savedCommunity.clearAll(); finished(); })}
          />
        ) : null}
        <MenuRow
          first={!origin && !savedCount}
          icon="cloud-offline-outline"
          label={t.settings.clearOffline}
          destructive
          onPress={() => confirmAction(t.settings.clearOffline, t.settings.clearOfflineConfirm, () => void removeKeysWithPrefix('cache:').then(finished))}
        />
      </MenuGroup>
      {done ? <Banner icon="checkmark-circle-outline" tone="info" text={t.settings.done} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: space.xxl },
  inset: { padding: space.sm },
});
