import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible';
import { Merriweather_700Bold } from '@expo-google-fonts/merriweather';
import { useFonts } from 'expo-font';
import { t } from '@parish/shared/strings';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { FavouritesProvider } from '@/lib/favourites';
import { SavedCommunityProvider } from '@/lib/savedCommunity';
import { OriginProvider } from '@/lib/location';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { useWelcome } from '@/lib/welcome';
import { font, useColors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SettingsProvider>
      <App />
    </SettingsProvider>
  );
}

function App() {
  const c = useColors();
  const { scheme } = useSettings();
  const welcome = useWelcome();
  // If a font fails to load, carry on with the system font rather than hang on the splash.
  const [loaded, error] = useFonts({ Merriweather_700Bold, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold });
  const ready = (loaded || !!error) && welcome.decided;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <OriginProvider>
      <FavouritesProvider>
      <SavedCommunityProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            // SDK 58 makes iOS headers see-through (Liquid Glass) by default; keep the solid,
            // high-contrast header this app is designed around.
            headerTransparent: false,
            headerStyle: { backgroundColor: c.background },
            headerTintColor: c.primary,
            headerTitleStyle: { color: c.text, fontFamily: font.serif },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: c.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="parish/[slug]" options={{ title: '' }} />
          <Stack.Screen name="report" options={{ title: t.report.title, presentation: 'modal' }} />
          <Stack.Screen name="services/[type]" options={{ title: '' }} />
          <Stack.Screen name="group/[id]" options={{ title: '' }} />
          <Stack.Screen name="event/[id]" options={{ title: '' }} />
          <Stack.Screen name="holy-days/index" options={{ title: '' }} />
          <Stack.Screen name="holy-days/[id]" options={{ title: '' }} />
          <Stack.Screen name="favourites" options={{ title: t.saved.title }} />
          <Stack.Screen name="settings" options={{ title: t.settings.title }} />
          <Stack.Screen name="faq" options={{ title: t.faq.title }} />
          <Stack.Screen name="account" options={{ title: t.account.title }} />
          <Stack.Screen name="about" options={{ title: t.about.title }} />
        </Stack>
        {welcome.show ? <WelcomeScreen onDone={welcome.dismiss} /> : null}
      </SavedCommunityProvider>
      </FavouritesProvider>
    </OriginProvider>
  );
}
