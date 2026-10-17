import Ionicons from '@expo/vector-icons/Ionicons';
import { t } from '@parish/shared/strings';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, useColors } from '@/lib/theme';

export default function TabsLayout() {
  const c = useColors();
  // Taller than the default 49 pt: the larger, hyperlegible labels need the room.
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, height: 64 + insets.bottom, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 14, lineHeight: 18, fontFamily: font.bold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.find, tabBarIcon: ({ color, size }) => <Ionicons name="search-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="parishes"
        options={{ title: t.tabs.parishes, tabBarIcon: ({ color, size }) => <Ionicons name="location-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="favourites"
        options={{ title: t.tabs.saved, tabBarIcon: ({ color, size }) => <Ionicons name="star-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: t.tabs.more, tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal-circle-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
