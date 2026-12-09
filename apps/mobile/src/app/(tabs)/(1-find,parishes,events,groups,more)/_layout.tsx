import { t } from '@parish/shared/strings';
import { Stack } from 'expo-router';
import { font, useColors } from '@/lib/theme';

/**
 * Each tab has its own stack of pages, so the tab bar stays at the bottom when a parish, event,
 * group or settings page opens. The detail pages are shared: they open inside whichever tab
 * they were opened from.
 */
const ROOT = { '(1-find)': 'index', '(parishes)': 'parishes', '(events)': 'events', '(groups)': 'groups', '(more)': 'more' } as const;

export const unstable_settings = {
  initialRouteName: 'index',
  parishes: { initialRouteName: 'parishes' },
  events: { initialRouteName: 'events' },
  groups: { initialRouteName: 'groups' },
  more: { initialRouteName: 'more' },
};

export default function TabStack({ segment }: { segment: string }) {
  const c = useColors();
  const root = ROOT[segment as keyof typeof ROOT] ?? 'index';
  return (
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
      <Stack.Screen name={root} options={{ headerShown: false }} />
      <Stack.Screen name="parish/[slug]" options={{ title: '' }} />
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
      <Stack.Screen name="report" options={{ title: t.report.title }} />
    </Stack>
  );
}
