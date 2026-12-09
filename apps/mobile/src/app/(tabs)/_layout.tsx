import Ionicons from '@expo/vector-icons/Ionicons';
import { t } from '@parish/shared/strings';
import { Tabs } from 'expo-router';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, useColors } from '@/lib/theme';

// A page opened straight from a link (a parish shared by text) goes in the first tab, by folder
// name: "1-" keeps Find ahead of the others. Web addresses don't include these folder names.
export const unstable_settings = { initialRouteName: '(1-find)' };

export default function TabsLayout() {
  const c = useColors();
  // Taller than the default 49 pt: the larger, hyperlegible labels need the room.
  const insets = useSafeAreaInsets();
  // In a phone's browser the bar can sit right on the screen's rounded bottom edge (Safari often
  // reports no safe area), so the web app always keeps some space under the labels.
  const bottom = Platform.OS === 'web' ? Math.max(insets.bottom, 16) : insets.bottom;
  // Five tabs: on the narrowest phones (iPhone SE, 320 pt) 14 pt would cut "Parishes" short.
  const narrow = useWindowDimensions().width < 360;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, height: 64 + bottom, paddingTop: 6, paddingBottom: bottom },
        tabBarLabelStyle: { fontSize: narrow ? 12 : 14, lineHeight: 18, fontFamily: font.bold },
      }}
    >
      <Tabs.Screen
        name="(1-find)"
        options={{ title: t.tabs.find, tabBarIcon: ({ color, size }) => <Ionicons name="search-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="(parishes)"
        options={{ title: t.tabs.parishes, tabBarIcon: ({ color, size }) => <Ionicons name="location-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="(events)"
        options={{ title: t.tabs.events, tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="(groups)"
        options={{ title: t.tabs.groups, tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="(more)"
        options={{ title: t.tabs.more, tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal-circle-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
