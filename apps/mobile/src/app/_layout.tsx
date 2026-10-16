import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FavouritesProvider } from '@/lib/favourites';
import { OriginProvider } from '@/lib/location';
import { serif, useColors } from '@/lib/theme';

export default function RootLayout() {
  const c = useColors();
  return (
    <OriginProvider>
      <FavouritesProvider>
        <StatusBar style="auto" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: c.background },
            headerTintColor: c.accent,
            headerTitleStyle: { color: c.text, fontFamily: serif },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: c.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="parish/[slug]" options={{ title: '' }} />
          <Stack.Screen name="report" options={{ title: 'Report a problem', presentation: 'modal' }} />
          <Stack.Screen name="services/[type]" options={{ title: '' }} />
          <Stack.Screen name="holy-days/index" options={{ title: '' }} />
          <Stack.Screen name="holy-days/[id]" options={{ title: '' }} />
        </Stack>
      </FavouritesProvider>
    </OriginProvider>
  );
}
