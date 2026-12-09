import { t } from '@parish/shared/strings';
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
    t.calendar.note,
    t.calendar.from,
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
    Alert.alert(t.errors.calendarTitle, t.errors.calendarBody);
  }
}

function localStamp(date: string, time: string | null) {
  return date.replace(/-/g, '') + (time ? `T${time.slice(0, 5).replace(':', '')}00` : '');
}

/** A start time with no end shows as an hour (to 11:59 PM at the latest). */
function oneHourLater(time: string) {
  const h = Number(time.slice(0, 2));
  return h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${time.slice(3, 5)}`;
}

function nextDay(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

async function openCalendar(icsPath: string, google: Record<string, string>) {
  try {
    if (Platform.OS === 'ios' && url && anonKey) {
      await Linking.openURL(`${url}/rest/v1/rpc/${icsPath}&apikey=${encodeURIComponent(anonKey)}`);
      return;
    }
    await Linking.openURL(`https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', ...google })}`);
  } catch {
    Alert.alert(t.errors.calendarTitle, t.errors.calendarBody);
  }
}

export interface CalendarEvent {
  id: string;
  title: string;
  parishName: string | null;
  location: string;
  timezone: string;
  startsOn: string;
  startLocal: string | null;
  endsOn: string | null;
  endLocal: string | null;
  description: string | null;
}

/** An event, in the parish's own time zone. Same approach as Mass times above. */
export function addEventToCalendar(e: CalendarEvent): Promise<void> {
  const last = e.endsOn ?? e.startsOn;
  const dates = !e.startLocal
    ? `${localStamp(e.startsOn, null)}/${localStamp(nextDay(last), null)}`
    : `${localStamp(e.startsOn, e.startLocal)}/${
        e.endLocal ? localStamp(last, e.endLocal) : localStamp(e.startsOn, oneHourLater(e.startLocal))
      }`;
  return openCalendar(`event_ics?p_event_id=${e.id}`, {
    text: e.parishName ? `${e.title} · ${e.parishName}` : e.title,
    dates,
    ctz: e.timezone,
    details: [e.description, t.calendar.from].filter(Boolean).join('\n'),
    location: e.location,
  });
}

export interface CalendarGroup {
  id: string;
  name: string;
  location: string;
  timezone: string;
  rrule: string;
  firstDate: string;
  startLocal: string;
  durationMin: number;
  description: string | null;
}

/** A group's meetings as a repeating entry, starting at its next meeting. */
export function addGroupToCalendar(g: CalendarGroup): Promise<void> {
  const [h, m] = g.startLocal.split(':').map(Number) as [number, number];
  const endMin = h * 60 + m + g.durationMin;
  const endDate = endMin >= 1440 ? nextDay(g.firstDate) : g.firstDate;
  const end = `${String(Math.floor((endMin % 1440) / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  return openCalendar(`group_ics?p_group_id=${g.id}&p_first=${g.firstDate}`, {
    text: g.name,
    dates: `${localStamp(g.firstDate, g.startLocal)}/${localStamp(endDate, end)}`,
    ctz: g.timezone,
    recur: `RRULE:${g.rrule}`,
    details: [g.description, t.calendar.from].filter(Boolean).join('\n'),
    location: g.location,
  });
}
