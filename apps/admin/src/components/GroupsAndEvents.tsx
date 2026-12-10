import { ACTIVITY_KINDS, CHAT_NAMES, chatPlatform, checkEventForm, checkGroupForm, describeEventWhen, describeMeeting, eventLastDay, kindLabel, type ActivityKind, type EventCost } from '@parish/shared/community';
import { deviceLocalDate, formatDate, languageName } from '@parish/shared/display';
import { DAYS, DAY_NAMES, ORDINAL_NAMES, durationBetween, endTime, patternToRrule, rruleToPattern, type Day, type Ordinal, type Pattern } from '@parish/shared/schedule-form';
import { useCallback, useEffect, useState } from 'react';
import { must, pinEwkt, supabase, type ConnectionRow, type EventRow, type GroupRow } from '../lib/db';
import { geocodeAddress } from '../lib/geocode';
import { GroupBadge } from './GroupSymbol';
import { GroupBanner, GroupLogo, removeLogoFile } from './GroupLogo';
import { ConfirmButton } from './ConfirmButton';
import { MapPicker } from './MapPicker';
import { COMMON_LANGUAGES } from '../lib/labels';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const blank = (s: string) => s.trim() || null;

/**
 * A parish's groups (meet regularly) and events (have a date), on the parish page of the
 * dashboard. Parish managers and admins add, change, hide and remove them.
 */
export function GroupsAndEvents({ parishId, onSaved }: { parishId: string; onSaved: (message: string) => void }) {
  const [all, setAll] = useState<GroupRow[] | null>(null);
  const [requests, setRequests] = useState<(ConnectionRow & { parish_group: Pick<GroupRow, 'name' | 'city' | 'description' | 'website'> | null })[]>([]);
  const [editingGroup, setEditingGroup] = useState<GroupRow | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [g, c] = await Promise.all([
        supabase.from('parish_group').select('*').eq('parish_id', parishId).order('name'),
        supabase.from('group_parish_request').select('*, parish_group ( name, city, description, website )')
          .eq('parish_id', parishId).eq('status', 'pending').order('created_at'),
      ]);
      setAll(must(g) as GroupRow[]);
      setRequests(must(c) as typeof requests);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [parishId]);
  useEffect(() => void load(), [load]);

  const saved = async (message: string) => {
    setEditingGroup(null);
    await load();
    onSaved(message);
  };

  if (!all) return <section className="card"><h2>Groups & events</h2><p className="muted">{error ?? 'Loading…'}</p></section>;
  const groups = all.filter((g) => g.run_by === 'parish');
  const connected = all.filter((g) => g.run_by === 'organizer');

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Groups</h2>
            <p className="muted small" style={{ margin: 0 }}>Groups that meet regularly: Knights of Columbus, Bible study, young adults, the choir.</p>
          </div>
          {!editingGroup && <button onClick={() => setEditingGroup('new')}>+ Add a group</button>}
        </div>
        {editingGroup && (
          <GroupForm
            initial={editingGroup === 'new' ? null : editingGroup}
            onCancel={() => setEditingGroup(null)}
            onSave={async (row) => {
              if (editingGroup === 'new') must(await supabase.from('parish_group').insert({ ...row, run_by: 'parish', parish_id: parishId }));
              else must(await supabase.from('parish_group').update(row).eq('id', editingGroup.id));
              await saved('Group saved.');
            }}
          />
        )}
        {groups.length === 0 && !editingGroup && <p className="muted">No groups yet.</p>}
        {groups.map((g) => (
          <div key={g.id} className="service">
            <div className="when">{g.name}</div>
            <div style={{ flex: 1 }}>
              <div>{describeMeeting({ rrule: g.rrule, startLocal: g.start_local, durationMin: g.duration_min, scheduleNote: g.schedule_note })}</div>
              <div className="small muted">
                {kindsLabel(g)}
                {g.location_name ? ` · ${g.location_name}` : ''}
                {g.last_verified_at ? ` · Confirmed ${formatDate(g.last_verified_at)}` : ''}
              </div>
            </div>
            {g.status !== 'live' && <span className="pill warn">Hidden</span>}
            {g.status === 'live' && !g.in_feed && <span className="pill">Not in Groups tab</span>}
            <div className="row">
              <button className="secondary" onClick={() => setEditingGroup(g)}>Edit</button>
              <ConfirmButton
                label="Remove"
                question={`Remove “${g.name}”? Its events stay, without the link to the group.`}
                onConfirm={async () => {
                  must(await supabase.from('parish_group').delete().eq('id', g.id));
                  await removeLogoFile(g.logo_path, g.banner_path);
                  await saved('Group removed.');
                }}
              />
            </div>
          </div>
        ))}
      </section>

      {(requests.length > 0 || connected.length > 0) && (
        <section className="card" id="independent-groups">
          <h2>Groups with their own organizers</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Catholic groups whose organizers manage them on Anthony themselves. Connected groups are listed on your parish’s page in the app.
            Their organizers keep them up to date; you can disconnect one at any time.
          </p>
          {requests.map((c) => <ConnectionRequest key={c.id} c={c} onDone={async (m) => saved(m)} />)}
          {connected.map((g) => (
            <div key={g.id} className="service">
              <div className="when">{g.name}</div>
              <div style={{ flex: 1 }}>
                <div className="small muted">{kindsLabel(g)}{g.city ? ` · ${g.city}` : ''} · Connected</div>
              </div>
              {g.status !== 'live' && <span className="pill warn">Hidden by organizer</span>}
              <ConfirmButton
                label="Disconnect"
                question={`Disconnect “${g.name}”? It will no longer show on your parish’s page. Its organizers keep running it.`}
                onConfirm={async () => {
                  must(await supabase.rpc('disconnect_group', { p_group_id: g.id }));
                  await saved('Group disconnected.');
                }}
              />
            </div>
          ))}
        </section>
      )}

      <EventsSection parishId={parishId} groups={groups} onSaved={onSaved} />
    </>
  );
}

/** At the top of the parish page: independent groups waiting for the parish's answer. */
export function ConnectionNotice({ parishId }: { parishId: string }) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    void supabase.from('group_parish_request').select('parish_group ( name )').eq('parish_id', parishId).eq('status', 'pending')
      .then(({ data }) => setNames(((data ?? []) as unknown as { parish_group: { name: string } | null }[]).map((r) => r.parish_group?.name ?? 'A group')));
  }, [parishId]);
  if (names.length === 0) return null;
  return (
    <div className="banner warn" role="status">
      {names.length === 1 ? `${names[0]} asks` : `${names.length} groups ask`} to be listed on your parish’s page.{' '}
      <a href="#independent-groups">Review</a>
    </div>
  );
}

/** An organizer asking the parish to list their group. The parish accepts or declines. */
function ConnectionRequest({ c, onDone }: {
  c: ConnectionRow & { parish_group: Pick<GroupRow, 'name' | 'city' | 'description' | 'website'> | null }; onDone: (message: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const g = c.parish_group;
  const answer = async (accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      must(await supabase.rpc('decide_group_connection', { p_request_id: c.id, p_accept: accept, p_note: note || null }));
      await onDone(accept ? 'Group connected. It now shows on your parish’s page.' : 'Request declined.');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="panel" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{g?.name ?? 'A group (currently hidden)'}{g?.city ? `, ${g.city}` : ''}</strong>
        <span className="pill accent">Asks to connect</span>
      </div>
      {g?.description && <p className="small" style={{ margin: 0 }}>{g.description}</p>}
      {g?.website && <a className="small" href={g.website} target="_blank" rel="noreferrer">{g.website} ↗</a>}
      {c.message && <blockquote className="report" style={{ margin: 0 }}>“{c.message}”</blockquote>}
      <label className="field">Note to the organizer <span className="hint">Optional</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </label>
      {error && <div className="banner error">{error}</div>}
      <div className="row">
        <button disabled={busy} onClick={() => void answer(true)}>Connect to our parish</button>
        <button className="secondary" disabled={busy} onClick={() => void answer(false)}>Decline</button>
      </div>
    </div>
  );
}

/**
 * Events: a parish's (parishId), or an organizer group's (groupId). An organizer's events
 * belong to their group and may be held somewhere other than the group's usual place.
 */
export function EventsSection({ parishId, groupId, groups, onSaved }: {
  parishId?: string; groupId?: string; groups: GroupRow[]; onSaved: (message: string) => void;
}) {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventRow | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => deviceLocalDate(new Date()));

  const load = useCallback(async () => {
    try {
      const q = supabase.from('parish_event').select('*').order('starts_on');
      setEvents(must(await (parishId ? q.eq('parish_id', parishId) : q.eq('group_id', groupId!).is('parish_id', null))) as EventRow[]);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [parishId, groupId]);
  useEffect(() => void load(), [load]);

  const saved = async (message: string) => {
    setEditingEvent(null);
    await load();
    onSaved(message);
  };

  if (!events) return <section className="card"><h2>Events</h2><p className="muted">{error ?? 'Loading…'}</p></section>;
  const upcoming = events.filter((e) => eventLastDay(toWhen(e)) >= today);
  const past = events.filter((e) => eventLastDay(toWhen(e)) < today);
  const owner = parishId ? { parish_id: parishId } : { parish_id: null, group_id: groupId! };

  return (
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Events</h2>
            <p className="muted small" style={{ margin: 0 }}>{parishId ? 'Things on a date: a retreat, a parish picnic, a fish fry.' : 'Things on a date: a talk, a retreat, a night of prayer.'} They disappear from the app once they’re over.</p>
          </div>
          {!editingEvent && <button onClick={() => setEditingEvent('new')}>+ Add an event</button>}
        </div>
        {editingEvent && (
          <EventForm
            initial={editingEvent === 'new' ? null : editingEvent}
            groups={parishId ? groups : []}
            independent={!parishId}
            today={today}
            onCancel={() => setEditingEvent(null)}
            onSave={async (row) => {
              if (editingEvent === 'new') must(await supabase.from('parish_event').insert({ ...row, ...owner }));
              else must(await supabase.from('parish_event').update(row).eq('id', editingEvent.id));
              await saved('Event saved.');
            }}
          />
        )}
        {upcoming.length === 0 && !editingEvent && <p className="muted">No upcoming events.</p>}
        {upcoming.map((e) => (
          <div key={e.id} className="service">
            <div className="when">{describeEventWhen(toWhen(e))}</div>
            <div style={{ flex: 1 }}>
              <div>{e.title}</div>
              <div className="small muted">
                {kindLabel(e.kind)}
                {parishId && e.group_id ? ` · ${groups.find((g) => g.id === e.group_id)?.name ?? ''}` : ''}
                {e.location_name ? ` · ${e.location_name}` : ''}
              </div>
            </div>
            {e.status !== 'live' && <span className="pill warn">Hidden</span>}
            <div className="row">
              <button className="secondary" onClick={() => setEditingEvent(e)}>Edit</button>
              <ConfirmButton
                label="Remove"
                question={`Remove “${e.title}”?`}
                onConfirm={async () => {
                  must(await supabase.from('parish_event').delete().eq('id', e.id));
                  await saved('Event removed.');
                }}
              />
            </div>
          </div>
        ))}
        {past.length > 0 && <p className="small muted">{past.length} past {past.length === 1 ? 'event' : 'events'} kept for records.</p>}
      </section>
  );
}

const toWhen = (e: EventRow) => ({ startsOn: e.starts_on, startLocal: e.start_local, endsOn: e.ends_on, endLocal: e.end_local });

// ---------------------------------------------------------------------------------------------

type Contact = Pick<GroupRow, 'contact_name' | 'contact_email' | 'contact_phone' | 'website'>;

function useContact(initial: Contact | null) {
  const [name, setName] = useState(initial?.contact_name ?? '');
  const [email, setEmail] = useState(initial?.contact_email ?? '');
  const [phone, setPhone] = useState(initial?.contact_phone ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const fields = (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Contact <span className="hint">Optional. Shown to people in the app.</span></legend>
      <div className="grid2">
        <label className="field">Name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grand Knight John Smith" /></label>
        <label className="field">Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Phone <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field">Web page <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" /></label>
      </div>
    </fieldset>
  );
  const row: Contact = { contact_name: blank(name), contact_email: blank(email), contact_phone: blank(phone), website: blank(website) };
  return { fields, row, email, website };
}

/** "Young adults, Bible study": every type of a group, main first. */
export function kindsLabel(g: { kind: ActivityKind; kinds?: ActivityKind[] | null }): string {
  return (g.kinds?.length ? g.kinds : [g.kind]).map(kindLabel).join(', ');
}

export const MAX_KINDS = 5;

/**
 * A group's types as tappable buttons, the same list as the app's filters. Several may be on;
 * the first one chosen is the main type (shown on the app's tile).
 */
export function KindsPicker({ value, onChange }: { value: ActivityKind[]; onChange: (k: ActivityKind[]) => void }) {
  const toggle = (k: ActivityKind) =>
    onChange(value.includes(k) ? value.filter((x) => x !== k) : value.length >= MAX_KINDS ? value : [...value, k]);
  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
      <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
        Type <span className="hint">Choose every one that fits (up to {MAX_KINDS}). The app lists the group under each. The first is its main type.</span>
      </legend>
      <div className="days">
        {ACTIVITY_KINDS.map((k) => {
          const on = value.includes(k);
          return (
            <label key={k} className={on ? 'on' : undefined}>
              <input type="checkbox" checked={on} onChange={() => toggle(k)} disabled={!on && value.length >= MAX_KINDS} />
              {kindLabel(k)}{on && value[0] === k && value.length > 1 ? ' · main' : ''}
            </label>
          );
        })}
      </div>
      {value.length > 0 && (
        <div className="row small" style={{ alignItems: 'center', gap: 10 }}>
          <GroupBadge kind={value[0]!} />
          <span className="muted">The app shows this symbol for {kindLabel(value[0]!)} groups, unless the group has its own logo.</span>
        </div>
      )}
      {value.length > 1 && (
        <div className="row small" style={{ alignItems: 'center', gap: 6 }}>
          Main type:
          <select value={value[0]} onChange={(e) => onChange([e.target.value as ActivityKind, ...value.filter((x) => x !== e.target.value)])}>
            {value.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
          </select>
        </div>
      )}
    </fieldset>
  );
}

function LanguageField({ language, setLanguage }: { language: string; setLanguage: (l: string) => void }) {
  return (
    <label className="field">
      Language <span className="hint">Optional</span>
      <select value={language} onChange={(e) => setLanguage(e.target.value)}>
        <option value="">Not specified</option>
        {COMMON_LANGUAGES.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
      </select>
    </label>
  );
}

function KindAndLanguage({ kind, setKind, language, setLanguage }: {
  kind: ActivityKind; setKind: (k: ActivityKind) => void; language: string; setLanguage: (l: string) => void;
}) {
  return (
    <div className="grid2">
      <label className="field">
        Type
        <select value={kind} onChange={(e) => setKind(e.target.value as ActivityKind)}>
          {ACTIVITY_KINDS.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
        </select>
      </label>
      <label className="field">
        Language <span className="hint">Optional</span>
        <select value={language} onChange={(e) => setLanguage(e.target.value)}>
          <option value="">Not specified</option>
          {COMMON_LANGUAGES.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
        </select>
      </label>
    </div>
  );
}

function Place({ locationName, setLocationName, address, setAddress }: {
  locationName: string; setLocationName: (s: string) => void; address: string; setAddress: (s: string) => void;
}) {
  return (
    <div className="grid2">
      <label className="field">Where <span className="hint">Optional. e.g. “Parish hall”, “Church basement”</span>
        <input value={locationName} onChange={(e) => setLocationName(e.target.value)} />
      </label>
      <label className="field">Address <span className="hint">Only if it isn’t at the parish</span>
        <input value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
    </div>
  );
}

type Pin = { lat: number; lng: number } | null;

/**
 * A place of its own, for independent groups and their events: the name of the place, the
 * street address and city, and a map pin (found from the address, then dragged into place).
 * `required`: groups must have one; an event only when it's held somewhere other than usual.
 */
function OwnPlace({ required, locationName, setLocationName, address, setAddress, city, setCity, pin, setPin }: {
  required: boolean;
  locationName: string; setLocationName: (s: string) => void;
  address: string; setAddress: (s: string) => void;
  city: string; setCity: (s: string) => void;
  pin: Pin; setPin: (p: Pin) => void;
}) {
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const find = async () => {
    setFinding(true);
    setNote(null);
    try {
      const [hit] = await geocodeAddress([address, city].filter((x) => x.trim()).join(', '));
      if (hit) setPin({ lat: hit.lat, lng: hit.lng });
      else setNote('We couldn’t find that address. Check it, or try just the street and city.');
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setFinding(false);
    }
  };
  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
        Where {required ? '' : <span className="hint">Leave the address empty if it’s at the group’s usual place.</span>}
      </legend>
      <label className="field">Name of the place <span className="hint">Optional. e.g. “Second Cup on Main St”, “St. Mary’s parish hall”</span>
        <input value={locationName} onChange={(e) => setLocationName(e.target.value)} maxLength={200} />
      </label>
      <div className="grid2">
        <label className="field">Street address {required && <span className="hint">Required</span>}
          <input value={address} onChange={(e) => { setAddress(e.target.value); setPin(null); }} required={required} maxLength={300} />
        </label>
        <label className="field">City {required && <span className="hint">Required</span>}
          <input value={city} onChange={(e) => { setCity(e.target.value); setPin(null); }} required={required || !!address.trim()} maxLength={100} />
        </label>
      </div>
      {(address.trim() || required) && (
        <div className="stack">
          <div className="row">
            <button type="button" className="secondary" disabled={finding || !address.trim() || !city.trim()} onClick={() => void find()}>
              {finding ? 'Finding…' : pin ? 'Find the address again' : 'Find on the map'}
            </button>
            <span className="small muted">{pin ? 'Drag the pin, or click the map, to put it exactly on the place.' : 'Needed so people nearby can find it.'}</span>
          </div>
          {note && <div className="banner warn">{note}</div>}
          {pin && <MapPicker lat={pin.lat} lng={pin.lng} onChange={(lat, lng) => setPin({ lat, lng })} />}
        </div>
      )}
    </fieldset>
  );
}

const startPin = (row: { lat?: number | null; lng?: number | null } | null): Pin =>
  row?.lat != null && row?.lng != null ? { lat: row.lat, lng: row.lng } : null;

function Problems({ list }: { list: string[] }) {
  return list.length ? <div className="banner error" role="alert">{list.map((p) => <div key={p}>{p}</div>)}</div> : null;
}

// The logo saves on its own (GroupLogo), so the form never overwrites it.
export type GroupSave = Omit<GroupRow, 'id' | 'parish_id' | 'run_by' | 'last_verified_at' | 'lat' | 'lng' | 'logo_path' | 'banner_path'>;

/** Add or edit a group. `independent`: an organizer's group, with its own address and map pin. */
export function GroupForm({ initial, draft, independent = false, onSave, onCancel }: {
  initial: GroupRow | null;
  /** A new group's starting values (e.g. from an organizer's sign-up). */
  draft?: Partial<GroupRow> | null;
  independent?: boolean; onSave: (row: GroupSave) => Promise<void>; onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? draft?.name ?? '');
  // A new group starts with no type: the organizer must choose (nothing lands in “Other” by accident).
  const [kinds, setKinds] = useState<ActivityKind[]>(initial?.kinds?.length ? initial.kinds : initial ? [initial.kind] : []);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [pattern, setPattern] = useState<Pattern>(initial ? rruleToPattern(initial.rrule) : { kind: 'weekly', days: ['TU'], months: [] });
  const [start, setStart] = useState(initial?.start_local?.slice(0, 5) ?? '19:00');
  const [end, setEnd] = useState(endTime(initial?.start_local?.slice(0, 5) ?? '19:00', initial?.duration_min ?? 90));
  const [note, setNote] = useState(initial?.schedule_note ?? '');
  const [language, setLanguage] = useState(initial?.language ?? '');
  const [locationName, setLocationName] = useState(initial?.location_name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [city, setCity] = useState(initial?.city ?? draft?.city ?? '');
  const [pin, setPin] = useState<Pin>(startPin(initial));
  const [hidden, setHidden] = useState(!!initial && initial.status !== 'live');
  const contact = useContact(initial ?? (draft?.website ? { contact_name: null, contact_email: null, contact_phone: null, website: draft.website } : null));
  const [joinUrl, setJoinUrl] = useState(initial?.join_url ?? '');
  const [chatUrl, setChatUrl] = useState(initial?.chat_url ?? '');
  const [inFeed, setInFeed] = useState(initial?.in_feed ?? true);
  const [logoPath, setLogoPath] = useState<string | null>(initial?.logo_path ?? null);
  const [bannerPath, setBannerPath] = useState<string | null>(initial?.banner_path ?? null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const months = pattern.kind === 'weekly' || pattern.kind === 'monthly' ? pattern.months : [];
  const [partYear, setPartYear] = useState(months.length > 0);
  const setMonths = (m: number[]) => (pattern.kind === 'weekly' || pattern.kind === 'monthly') && setPattern({ ...pattern, months: m });
  const duration = durationBetween(start || '00:00', end || '00:00');

  return (
    <form
      className="card"
      style={{ background: 'var(--surface-alt)' }}
      onSubmit={async (e) => {
        e.preventDefault();
        const list = checkGroupForm({ name, pattern, startLocal: start, durationMin: duration, scheduleNote: note, contactEmail: contact.email, website: contact.website, joinUrl, chatUrl });
        if (!kinds.length) list.unshift('Choose at least one type, so people can find the group under the right filter.');
        if (independent) {
          if (!address.trim() || !city.trim()) list.push('Enter the street address and city where the group meets.');
          else if (!pin) list.push('Press “Find on the map” so people nearby can find the group.');
        }
        setProblems(list);
        if (list.length) return;
        setBusy(true);
        try {
          const timed = pattern.kind !== 'none';
          await onSave({
            name: name.trim(), kind: kinds[0]!, kinds, description: blank(description),
            rrule: patternToRrule(pattern), start_local: timed ? start : null, duration_min: timed ? duration : 90,
            schedule_note: blank(note), language: language || null,
            location_name: blank(locationName), address: blank(address), ...contact.row, join_url: blank(joinUrl),
            chat_url: blank(chatUrl), in_feed: inFeed,
            ...(independent ? { city: blank(city), location: pin ? pinEwkt(pin.lat, pin.lng) : null } : { city: null }),
            status: hidden ? 'retired' : 'live',
          });
        } catch (err) {
          setProblems([(err as Error).message]);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{initial ? `Edit ${initial.name}` : 'Add a group'}</h3>
      <label className="field">Name <input value={name} onChange={(e) => setName(e.target.value)} placeholder={independent ? 'e.g. Theology on Tap Midtown' : 'e.g. Knights of Columbus Council 1234'} required /></label>
      <KindsPicker value={kinds} onChange={setKinds} />
      {initial ? (
        <>
          <GroupLogo groupId={initial.id} kind={kinds[0] ?? initial.kind} path={logoPath} onChange={setLogoPath} />
          <GroupBanner groupId={initial.id} path={bannerPath} onChange={setBannerPath} />
        </>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>You can add your own logo and banner once the group is saved.</p>
      )}
      <LanguageField language={language} setLanguage={setLanguage} />
      <label className="field">What it is <span className="hint">Optional. A sentence or two for newcomers: who it’s for, what happens.</span>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </label>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>When it meets</legend>
        <div className="row">
          <label className="check"><input type="radio" checked={pattern.kind === 'weekly'} onChange={() => setPattern({ kind: 'weekly', days: ['TU'], months })} />Every week</label>
          <label className="check"><input type="radio" checked={pattern.kind === 'monthly'} onChange={() => setPattern({ kind: 'monthly', ordinal: 1, day: 'TU', months })} />Once a month (e.g. second Tuesday)</label>
          <label className="check"><input type="radio" checked={pattern.kind === 'none'} onChange={() => setPattern({ kind: 'none' })} />No regular days</label>
          {pattern.kind === 'custom' ? <span className="pill warn">Advanced rule</span> : null}
        </div>
      </fieldset>

      {pattern.kind === 'weekly' && (
        <div className="days" role="group" aria-label="Days of the week">
          {DAYS.map((d) => (
            <label key={d} className={pattern.days.includes(d) ? 'on' : ''}>
              <input
                type="checkbox" aria-label={DAY_NAMES[d]} checked={pattern.days.includes(d)}
                onChange={() => setPattern({ ...pattern, days: pattern.days.includes(d) ? pattern.days.filter((x) => x !== d) : [...pattern.days, d] })}
              />
              {DAY_NAMES[d].slice(0, 3)}
            </label>
          ))}
        </div>
      )}
      {pattern.kind === 'monthly' && (
        <div className="row">
          <select aria-label="Which week" value={pattern.ordinal} onChange={(e) => setPattern({ ...pattern, ordinal: Number(e.target.value) as Ordinal })} style={{ width: 140 }}>
            {Object.entries(ORDINAL_NAMES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
          <select aria-label="Day" value={pattern.day} onChange={(e) => setPattern({ ...pattern, day: e.target.value as Day })} style={{ width: 160 }}>
            {DAYS.map((d) => <option key={d} value={d}>{DAY_NAMES[d]}</option>)}
          </select>
          <span className="muted">of every month</span>
        </div>
      )}
      {pattern.kind === 'custom' && (
        <label className="field">Rule (RRULE) <span className="hint">This group uses a rule the simple form can’t show. Edit carefully, or switch to “Every week”.</span>
          <input value={pattern.rrule} onChange={(e) => setPattern({ kind: 'custom', rrule: e.target.value })} />
        </label>
      )}
      {pattern.kind !== 'none' && (
        <div className="grid2">
          <label className="field">Starts <input type="time" value={start} onChange={(e) => { setStart(e.target.value); if (e.target.value) setEnd(endTime(e.target.value, duration)); }} required /></label>
          <label className="field">Ends <span className="hint">Approximate is fine</span><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
        </div>
      )}
      {(pattern.kind === 'weekly' || pattern.kind === 'monthly') && (
        <div className="stack">
          <label className="check">
            <input type="checkbox" checked={partYear} onChange={(e) => { setPartYear(e.target.checked); if (!e.target.checked) setMonths([]); }} />
            Only part of the year (e.g. September to June)
          </label>
          {partYear && (
            <div className="days" role="group" aria-label="Months" style={{ paddingLeft: 28 }}>
              {MONTHS.map((m, i) => (
                <label key={m} className={months.includes(i + 1) ? 'on' : ''}>
                  <input type="checkbox" checked={months.includes(i + 1)} onChange={() => setMonths(months.includes(i + 1) ? months.filter((x) => x !== i + 1) : [...months, i + 1])} />
                  {m}
                </label>
              ))}
            </div>
          )}
        </div>
      )}
      <label className="field">Note shown to people
        <span className="hint">{pattern.kind === 'none' ? 'Required: e.g. “Meets as announced in the bulletin”' : 'Optional. e.g. “No meetings in July and August”'}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </label>

      {independent
        ? <OwnPlace required locationName={locationName} setLocationName={setLocationName} address={address} setAddress={setAddress} city={city} setCity={setCity} pin={pin} setPin={setPin} />
        : <Place locationName={locationName} setLocationName={setLocationName} address={address} setAddress={setAddress} />}
      {contact.fields}
      <label className="field">Sign-up page
        <span className="hint">Optional. Where people sign up to join: the group’s form or a page on {independent ? 'its' : 'the parish'} website. Shown as a “Join” button.</span>
        <input type="url" value={joinUrl} onChange={(e) => setJoinUrl(e.target.value)} placeholder="https://…" />
      </label>
      <label className="field">Group chat
        <span className="hint">
          Optional. An invitation link to the group’s WhatsApp, Telegram, Signal, Discord or other chat. People tap it to ask to join;
          if your chat needs an admin to approve new members, that happens in the chat app as usual.
        </span>
        <input type="url" value={chatUrl} onChange={(e) => setChatUrl(e.target.value)} placeholder="e.g. https://chat.whatsapp.com/… or https://t.me/…" />
        {chatUrl.trim() && /^https?:\/\/\S+$/i.test(chatUrl.trim()) && (
          <span className="small muted">Shown in the app as “{chatPlatform(chatUrl) === 'other' ? 'Join the group chat' : `Join on ${CHAT_NAMES[chatPlatform(chatUrl)]}`}”.</span>
        )}
      </label>
      <label className="check">
        <input type="checkbox" checked={inFeed} onChange={(e) => setInFeed(e.target.checked)} />
        <span>Show in the app’s Groups tab <span className="hint">Untick to keep the group off the Groups tab. Its page still opens from a shared link, from its events, and from a connected parish’s page.</span></span>
      </label>
      <label className="check"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />Hide from the app completely for now</label>
      <Problems list={problems} />
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save group'}</button>
        <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

type EventSave = Omit<EventRow, 'id' | 'parish_id' | 'group_id' | 'lat' | 'lng'> & { group_id?: string | null };

function EventForm({ initial, groups, independent, today, onSave, onCancel }: {
  initial: EventRow | null; groups: GroupRow[]; independent: boolean; today: string; onSave: (row: EventSave) => Promise<void>; onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [kind, setKind] = useState<ActivityKind>(initial?.kind ?? 'social');
  const [groupId, setGroupId] = useState(initial?.group_id ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [startsOn, setStartsOn] = useState(initial?.starts_on ?? '');
  const [multiDay, setMultiDay] = useState(!!initial?.ends_on && initial.ends_on !== initial.starts_on);
  const [endsOn, setEndsOn] = useState(initial?.ends_on ?? '');
  const [startLocal, setStartLocal] = useState(initial?.start_local?.slice(0, 5) ?? '');
  const [endLocal, setEndLocal] = useState(initial?.end_local?.slice(0, 5) ?? '');
  const [language, setLanguage] = useState(initial?.language ?? '');
  const [locationName, setLocationName] = useState(initial?.location_name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [pin, setPin] = useState<Pin>(startPin(initial));
  const [hidden, setHidden] = useState(!!initial && initial.status !== 'live');
  const contact = useContact(initial);
  const [cost, setCost] = useState<EventCost | ''>(initial?.cost ?? '');
  const [costNote, setCostNote] = useState(initial?.cost_note ?? '');
  const [rsvp, setRsvp] = useState(initial?.rsvp_url ?? '');
  const [rsvpBy, setRsvpBy] = useState(initial?.rsvp_by ?? '');
  const [details, setDetails] = useState(initial?.details ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Picking a host group suggests its type.
  const chooseGroup = (id: string) => {
    setGroupId(id);
    const g = groups.find((x) => x.id === id);
    if (g && !initial) setKind(g.kind);
  };

  return (
    <form
      className="card"
      style={{ background: 'var(--surface-alt)' }}
      onSubmit={async (e) => {
        e.preventDefault();
        const last = multiDay ? endsOn : '';
        const list = checkEventForm({
          title, startsOn, startLocal, endsOn: last, endLocal, contactEmail: contact.email, website: contact.website, today, isNew: !initial,
          cost: cost || null, costNote, rsvp, rsvpBy,
        });
        if (independent && address.trim() && !pin) list.push('Press “Find on the map” for the event’s address, or leave the address empty if it’s at the group’s usual place.');
        setProblems(list);
        if (list.length) return;
        setBusy(true);
        try {
          await onSave({
            title: title.trim(), kind, ...(independent ? {} : { group_id: groupId || null }), description: blank(description),
            starts_on: startsOn, start_local: startLocal || null, ends_on: last || null, end_local: startLocal ? endLocal || null : null,
            language: language || null, location_name: blank(locationName), address: blank(address), ...contact.row,
            cost: cost || null, cost_note: blank(costNote), rsvp_url: blank(rsvp), rsvp_by: rsvp.trim() ? rsvpBy || null : null,
            details: blank(details),
            ...(independent
              ? { city: address.trim() ? blank(city) : null, location: address.trim() && pin ? pinEwkt(pin.lat, pin.lng) : null }
              : { city: null }),
            status: hidden ? 'retired' : 'live',
          });
        } catch (err) {
          setProblems([(err as Error).message]);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{initial ? `Edit ${initial.title}` : 'Add an event'}</h3>
      <label className="field">Title <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lenten fish fry" required /></label>
      <KindAndLanguage kind={kind} setKind={setKind} language={language} setLanguage={setLanguage} />
      {groups.length > 0 && (
        <label className="field">Hosted by <span className="hint">Optional</span>
          <select value={groupId} onChange={(e) => chooseGroup(e.target.value)}>
            <option value="">The parish</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      )}
      <label className="field">What it is <span className="hint">Optional. A sentence or two: who it’s for, what happens.</span>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </label>

      <div className="grid2">
        <label className="field">{multiDay ? 'First day' : 'Date'} <input type="date" value={startsOn} min={initial ? undefined : today} onChange={(e) => setStartsOn(e.target.value)} required /></label>
        {multiDay && <label className="field">Last day <input type="date" value={endsOn} min={startsOn || today} onChange={(e) => setEndsOn(e.target.value)} required /></label>}
      </div>
      <label className="check"><input type="checkbox" checked={multiDay} onChange={(e) => setMultiDay(e.target.checked)} />More than one day (a retreat, a mission)</label>
      <div className="grid2">
        <label className="field">Starts <span className="hint">Leave empty for all day</span><input type="time" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} /></label>
        <label className="field">Ends <span className="hint">Optional{multiDay ? ', on the last day' : ''}</span><input type="time" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} disabled={!startLocal} /></label>
      </div>

      {independent
        ? <OwnPlace required={false} locationName={locationName} setLocationName={setLocationName} address={address} setAddress={setAddress} city={city} setCity={setCity} pin={pin} setPin={setPin} />
        : <Place locationName={locationName} setLocationName={setLocationName} address={address} setAddress={setAddress} />}

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Cost</legend>
        <div className="row">
          <label className="check"><input type="radio" checked={cost === ''} onChange={() => setCost('')} />Not stated</label>
          <label className="check"><input type="radio" checked={cost === 'free'} onChange={() => setCost('free')} />Free of charge</label>
          <label className="check"><input type="radio" checked={cost === 'donation'} onChange={() => setCost('donation')} />Donate what you are able</label>
          <label className="check"><input type="radio" checked={cost === 'price'} onChange={() => setCost('price')} />There is a cost</label>
        </div>
        {cost !== '' && (
          <label className="field">{cost === 'price' ? 'How much' : 'Note'}
            <span className="hint">{cost === 'price' ? 'Required. e.g. “$10, children free” or “$25 per family”' : 'Optional. e.g. “Proceeds go to the food bank”'}</span>
            <input value={costNote} onChange={(e) => setCostNote(e.target.value)} maxLength={200} required={cost === 'price'} />
          </label>
        )}
      </fieldset>

      <div className="grid2">
        <label className="field">RSVP <span className="hint">Optional. Where people RSVP: a web page or form, or an email address.</span>
          <input value={rsvp} onChange={(e) => setRsvp(e.target.value)} placeholder="https://… or name@example.org" />
        </label>
        <label className="field">RSVP by <span className="hint">Optional</span>
          <input type="date" value={rsvpBy} max={startsOn || undefined} onChange={(e) => setRsvpBy(e.target.value)} disabled={!rsvp.trim()} />
        </label>
      </div>

      <label className="field">Details <span className="hint">Optional. Anything else people should know: what to bring, parking, accessibility, the day’s schedule.</span>
        <textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={4000} />
      </label>

      {contact.fields}
      <label className="check"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />Hide from the app for now</label>
      <Problems list={problems} />
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save event'}</button>
        <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
