import { describeMeeting } from '@parish/shared/community';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ConfirmButton } from '../components/ConfirmButton';
import { EventsSection, GroupForm, kindsLabel } from '../components/GroupsAndEvents';
import { ParishPicker, type ParishOption } from '../components/ParishPicker';
import { useAuth } from '../lib/auth-context';
import { must, supabase, type ConnectionRow, type GroupRow } from '../lib/db';
import { newId } from '../lib/uuid';
import { removeLogoFile } from '../components/GroupLogo';

/**
 * Organizers run Catholic groups that aren't run by a parish: a young adults group that meets in
 * a café, a book club. Their home lists their groups; with one group, it opens straight away.
 */
export function MyGroups() {
  const { access, refresh } = useAuth();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fromSignup, setFromSignup] = useState<GroupRow | null>(null);
  const groups = access.groups ?? [];
  // The first group starts from what they told us when signing up.
  useEffect(() => {
    if (groups.length) return;
    void supabase.from('access_request').select('new_group').eq('kind', 'organizer').order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => {
        const g = (data?.[0] as { new_group: { name: string; city?: string; website?: string } | null } | undefined)?.new_group;
        if (g) setFromSignup({ name: g.name, city: g.city ?? null, website: g.website ?? null } as GroupRow);
      });
  }, [groups.length]);
  if (groups.length === 1 && !adding && !message) return <Navigate to={`/group/${groups[0]!.id}`} replace />;

  return (
    <>
      <h1>{groups.length ? 'Your groups' : 'Add your group'}</h1>
      {message && <div className="banner ok" role="status">{message}</div>}
      {groups.length === 0 && !adding && (
        <section className="card">
          <p style={{ margin: 0 }}>
            Your account is ready. Add your group so people can find it in the Anthony app: when and where it meets, what it’s about,
            and how to get in touch. Then add your events.
          </p>
          <div className="row"><button onClick={() => setAdding(true)}>+ Add your group</button></div>
        </section>
      )}
      {groups.length > 0 && (
        <section className="card">
          {groups.map((g) => (
            <Link key={g.id} to={`/group/${g.id}`} className="service" style={{ textDecoration: 'none' }}>
              <span style={{ flex: 1 }}><strong>{g.name}</strong><br /><span className="small muted">{g.city}</span></span>
              <span aria-hidden>›</span>
            </Link>
          ))}
          {!adding && <div className="row"><button className="secondary" onClick={() => setAdding(true)}>+ Add another group</button></div>}
        </section>
      )}
      {adding && (
        <GroupForm
          initial={null}
          draft={groups.length ? null : fromSignup}
          independent
          onCancel={() => setAdding(false)}
          onSave={async (row) => {
            const id = newId();
            must(await supabase.from('parish_group').insert({ ...row, id, run_by: 'organizer', parish_id: null }));
            await refresh();
            setAdding(false);
            setMessage('Group added.');
            navigate(`/group/${id}`);
          }}
        />
      )}
    </>
  );
}

/** One independent group: its details, its connection to a parish, and its events. */
export function GroupEdit() {
  const { id } = useParams();
  const { isAdmin, refresh } = useAuth();
  const navigate = useNavigate();
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setGroup(must(await supabase.from('parish_group').select('*').eq('id', id!).single()) as GroupRow);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  const flash = (m: string) => {
    setMessage(m);
    window.setTimeout(() => setMessage((x) => (x === m ? null : x)), 4000);
  };

  if (!group) return <p className="muted">{error ? 'This group couldn’t be loaded. It may have been removed.' : 'Loading…'}</p>;
  const meeting = describeMeeting({ rrule: group.rrule, startLocal: group.start_local, durationMin: group.duration_min, scheduleNote: group.schedule_note });

  return (
    <>
      <p className="small" style={{ margin: 0 }}><Link to={isAdmin ? '/groups' : '/'}>‹ {isAdmin ? 'Groups with organizers' : 'Your groups'}</Link></p>
      <h1>{group.name}</h1>
      {message && <div className="banner ok" role="status">{message}</div>}

      {editing ? (
        <GroupForm
          initial={group}
          independent
          onCancel={() => setEditing(false)}
          onSave={async (row) => {
            must(await supabase.from('parish_group').update(row).eq('id', group.id));
            setEditing(false);
            await load();
            await refresh();
            flash('Group saved.');
          }}
        />
      ) : (
        <section className="card">
          <div className="card-head">
            <div>
              <div>{meeting}</div>
              <div className="small muted">
                {kindsLabel(group)} · {[group.location_name, group.address, group.city].filter(Boolean).join(', ')}
              </div>
            </div>
            <div className="row">
              {group.status !== 'live' && <span className="pill warn">Hidden</span>}
              <button className="secondary" onClick={() => setEditing(true)}>Edit</button>
            </div>
          </div>
          {group.description && <p style={{ margin: 0 }}>{group.description}</p>}
          {group.chat_url && (
            <p className="small" style={{ margin: 0 }}>
              Group chat: <a href={group.chat_url} target="_blank" rel="noreferrer">{group.chat_url} ↗</a>
            </p>
          )}
          {group.status === 'live' && (
            <label className="check">
              <input
                type="checkbox"
                checked={group.in_feed}
                onChange={async (e) => {
                  const on = e.target.checked;
                  must(await supabase.from('parish_group').update({ in_feed: on }).eq('id', group.id));
                  await load();
                  flash(on ? 'Your group now shows in the app’s Groups tab.' : 'Your group no longer shows in the Groups tab. Its page still opens from a link.');
                }}
              />
              <span>Show in the app’s Groups tab <span className="hint">You can change this at any time.</span></span>
            </label>
          )}
          <div className="row">
            <ConfirmButton
              label="Remove group"
              question={`Remove “${group.name}” and all its events from Anthony? This can’t be undone. To take it off the app for a while, edit it and choose “Hide from the app for now” instead.`}
              onConfirm={async () => {
                must(await supabase.from('parish_event').delete().eq('group_id', group.id).is('parish_id', null));
                must(await supabase.from('parish_group').delete().eq('id', group.id));
                await removeLogoFile(group.logo_path, group.banner_path);
                await refresh();
                navigate(isAdmin ? '/groups' : '/');
              }}
            />
          </div>
        </section>
      )}

      <ParishConnection group={group} onChange={async (m) => { await load(); flash(m); }} />
      <EventsSection groupId={group.id} groups={[group]} onSaved={flash} />
    </>
  );
}

/**
 * A group can ask one parish to list it on the parish's page. Nothing shows there until the
 * parish accepts. Either side can disconnect later.
 */
function ParishConnection({ group, onChange }: { group: GroupRow; onChange: (message: string) => Promise<void> }) {
  const [requests, setRequests] = useState<ConnectionRow[] | null>(null);
  const [parishes, setParishes] = useState<ParishOption[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([
      supabase.from('group_parish_request').select('*').eq('group_id', group.id).order('created_at', { ascending: false }).limit(5),
      supabase.from('parish').select('id, name, city').eq('is_active', true).order('name'),
    ]);
    setRequests(must(r) as ConnectionRow[]);
    setParishes(must(p) as ParishOption[]);
  }, [group.id]);
  useEffect(() => void load(), [load, group.parish_id]);

  const run = async (fn: () => Promise<void>, m: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      await onChange(m);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!requests) return null;
  const name = (pid: string) => parishes.find((p) => p.id === pid)?.name ?? 'the parish';
  const pending = requests.find((r) => r.status === 'pending');
  const last = requests[0];

  return (
    <section className="card">
      <h2>Connected parish</h2>
      {group.parish_id ? (
        <>
          <p style={{ margin: 0 }}>
            Connected to <strong>{name(group.parish_id)}</strong>. Your group also shows on the parish’s page in the app.
            You still run it; the parish can’t change it.
          </p>
          <div className="row">
            <ConfirmButton
              label="Disconnect"
              question={`Disconnect from ${name(group.parish_id)}? Your group stays in the app, but no longer shows on the parish’s page.`}
              onConfirm={() => run(async () => void must(await supabase.rpc('disconnect_group', { p_group_id: group.id })), 'Disconnected.')}
            />
          </div>
        </>
      ) : pending ? (
        <>
          <p style={{ margin: 0 }}>
            You asked <strong>{name(pending.parish_id)}</strong> to connect on {new Date(pending.created_at).toLocaleDateString()}.
            The parish’s staff will see your request when they next sign in.
          </p>
          <div className="row">
            <button className="secondary" disabled={busy} onClick={() => void run(
              async () => void must(await supabase.rpc('withdraw_group_connection', { p_request_id: pending.id })), 'Request withdrawn.')}>
              Withdraw the request
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={{ margin: 0 }}>
            Optional. If your group belongs to a parish, or meets at one, ask it to list your group on its page in the app.
            The parish decides; you keep managing the group yourself either way.
          </p>
          {last?.status === 'declined' && (
            <div className="banner warn">
              {name(last.parish_id)} declined your last request{last.decision_note ? `: “${last.decision_note}”` : '.'}
            </div>
          )}
          <ParishPicker parishes={parishes} value={chosen} onChange={(ids) => setChosen(ids.slice(-1))} label="Parish" />
          <label className="field">Message to the parish <span className="hint">Optional. Who you are and how your group is connected to the parish.</span>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </label>
          <div className="row">
            <button disabled={busy || chosen.length === 0} onClick={() => void run(async () => {
              must(await supabase.rpc('request_group_connection', { p_group_id: group.id, p_parish_id: chosen[0], p_message: note || null }));
              setChosen([]);
              setNote('');
            }, 'Request sent to the parish.')}>
              {busy ? 'Sending…' : 'Ask the parish to connect'}
            </button>
          </div>
        </>
      )}
      {error && <div className="banner error" role="alert">{error}</div>}
    </section>
  );
}

/** Admins: every independent group, and who runs it. */
interface WaitingOrganizer {
  account_id: string;
  decided_at: string | null;
  new_group: { name: string; city?: string } | null;
  account: { email: string; full_name: string | null; status: string } | null;
}

export function IndependentGroups() {
  const [rows, setRows] = useState<(GroupRow & { group_organizer: { account: { email: string; full_name: string | null } | null }[] })[] | null>(null);
  // Approving an organizer doesn't create their group: they add it themselves (address, map pin,
  // meeting times). Until they do, list them here so an approval doesn't seem to vanish.
  const [waiting, setWaiting] = useState<WaitingOrganizer[]>([]);
  useEffect(() => {
    void supabase.from('parish_group').select('*, group_organizer ( account ( email, full_name ) )').eq('run_by', 'organizer').order('name')
      .then((r) => setRows(must(r) as typeof rows));
    void Promise.all([
      supabase.from('access_request')
        .select('account_id, decided_at, new_group, account!access_request_account_id_fkey ( email, full_name, status )')
        .eq('kind', 'organizer').eq('status', 'approved').order('decided_at', { ascending: false }),
      supabase.from('group_organizer').select('account_id'),
    ]).then(([requests, links]) => {
      const hasGroup = new Set((must(links) as { account_id: string }[]).map((l) => l.account_id));
      const seen = new Set<string>();
      setWaiting((must(requests) as unknown as WaitingOrganizer[]).filter((r) => {
        if (hasGroup.has(r.account_id) || seen.has(r.account_id) || r.account?.status !== 'active') return false;
        seen.add(r.account_id);
        return true;
      }));
    });
  }, []);
  if (!rows) return <p className="muted">Loading…</p>;
  return (
    <>
      <h1>Groups with their own organizers</h1>
      <p className="muted" style={{ margin: 0 }}>
        Catholic groups managed by their own organizer accounts (part of a parish or independent). Organizers sign up at /signup and are approved on the Requests page.
      </p>
      <section className="card">
        {rows.length === 0 && <p className="muted">None yet.</p>}
        {waiting.length > 0 && (
          <>
            <h2 style={{ margin: '8px 0 0' }}>Approved, waiting for the organizer to add their group</h2>
            <p className="small muted" style={{ margin: 0 }}>
              These organizers can sign in now. Their group appears above, and in the app, once they add where and when it meets.
            </p>
            {waiting.map((w) => (
              <div key={w.account_id} className="service">
                <span style={{ flex: 1 }}>
                  <strong>{w.new_group?.name ?? 'Group not named yet'}</strong> <span className="pill">Not added yet</span><br />
                  <span className="small muted">
                    {w.new_group?.city ? `${w.new_group.city} · ` : ''}Organizer {w.account?.full_name || w.account?.email}
                    {w.decided_at ? ` · approved ${new Date(w.decided_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''}
                  </span>
                </span>
              </div>
            ))}
          </>
        )}
        {rows.map((g) => (
          <Link key={g.id} to={`/group/${g.id}`} className="service" style={{ textDecoration: 'none' }}>
            <span style={{ flex: 1 }}>
              <strong>{g.name}</strong>{g.status !== 'live' && <span className="pill warn"> Hidden</span>}<br />
              <span className="small muted">
                {kindsLabel(g)} · {g.city}{g.parish_id ? ' · Connected to a parish' : ''} · Run by{' '}
                {g.group_organizer.map((o) => o.account?.full_name || o.account?.email).filter(Boolean).join(', ') || 'no one (admins only)'}
              </span>
            </span>
            <span aria-hidden>›</span>
          </Link>
        ))}
      </section>
    </>
  );
}
