import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible';
import { Merriweather_700Bold } from '@expo-google-fonts/merriweather';
import { useFonts } from 'expo-font';
import { t } from '@parish/shared/strings';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { FavouritesProvider } from '@/lib/favourites';
import { OriginProvider } from '@/lib/location';
import { font, useColors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const c = useColors();
  // If a font fails to load, carry on with the system font rather than hang on the splash.
  const [loaded, error] = useFonts({ Merriweather_700Bold, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold });
  const ready = loaded || !!error;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <OriginProvider>
      <FavouritesProvider>
        <StatusBar style="auto" />
        <Stack
          screenOptions={{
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
          <Stack.Screen name="holy-days/index" options={{ title: '' }} />
          <Stack.Screen name="holy-days/[id]" options={{ title: '' }} />
        </Stack>
      </FavouritesProvider>
    </OriginProvider>
  );
}
