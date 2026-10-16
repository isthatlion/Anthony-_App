import { Alert, Linking, Platform } from 'react-native';

export interface CalendarItem {
  occurrenceId: number | null;
  title: string;
  parishName: string;
  location: string;
  startsAt: string;
  endsAt: string;
  details?: string | null;
}

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function googleDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Adds a service to the phone's calendar without needing calendar permission (which Expo Go
 * can't request):
 *  - iPhone: opens the event as an .ics file served by our API; Safari offers "Add to Calendar".
 *  - Android/web: opens Google Calendar's prefilled "new event" page.
 */
export async function addToCalendar(item: CalendarItem): Promise<void> {
  const details = [
    item.details,
    'Times can change for holidays. Please check the parish bulletin.',
    'From Parish Finder',
  ].filter(Boolean).join('\n');
  try {
    if (Platform.OS === 'ios' && item.occurrenceId && url && anonKey) {
      await Linking.openURL(
        `${url}/rest/v1/rpc/occurrence_ics?p_occurrence_id=${item.occurrenceId}&apikey=${encodeURIComponent(anonKey)}`,
      );
      return;
    }
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: `${item.title} · ${item.parishName}`,
      dates: `${googleDate(item.startsAt)}/${googleDate(item.endsAt)}`,
      details,
      location: item.location,
    });
    await Linking.openURL(`https://calendar.google.com/calendar/render?${params}`);
  } catch {
    Alert.alert("Couldn't add to calendar", 'Your phone could not open the calendar link.');
  }
}
