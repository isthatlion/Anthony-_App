import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useColors } from '@/lib/theme';

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Find', tabBarIcon: ({ color, size }) => <Ionicons name="search-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="parishes"
        options={{ title: 'Parishes', tabBarIcon: ({ color, size }) => <Ionicons name="location-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="favourites"
        options={{ title: 'Saved', tabBarIcon: ({ color, size }) => <Ionicons name="star-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="about"
        options={{ title: 'About', tabBarIcon: ({ color, size }) => <Ionicons name="information-circle-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
