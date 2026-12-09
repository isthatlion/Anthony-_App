import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ParishPicker, type ParishOption } from '../components/ParishPicker';
import { must, supabase, type AccountRow, type Diocese } from '../lib/db';
import { ACCOUNT_STATUS_LABELS, PARISH_ROLE_LABELS } from '../lib/labels';
import type { AccessRequestRow } from './MyRequests';

interface ParishInfo extends ParishOption {
  phone: string | null;
  email: string | null;
  website: string | null;
  is_active: boolean;
  address_line: string;
  province: string;
  postal_code: string | null;
  diocese_id: string;
  lat: number | null;
  lng: number | null;
}

interface ChangeRow {
  id: string;
  parish_id: string;
  account_id: string | null;
  changes: Record<string, string | number>;
  message: string | null;
  status: string;
  created_at: string;
}

interface Data {
  requests: AccessRequestRow[];
  history: AccessRequestRow[];
  accounts: AccountRow[];
  parishes: ParishInfo[];
  managers: { account_id: string; parish_id: string }[];
  changes: ChangeRow[];
  dioceses: Diocese[];
}

const OVERDUE_DAYS = 3;
/** Fired after a decision so the menu's waiting count updates. */
export const QUEUE_CHANGED = 'anthony:queue-changed';
const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|rogers|bell|sympatico|shaw|telus|cogeco|videotron|gmx|mail)\./;

async function fetchData(showDecided: boolean): Promise<Data> {
  const open = ['pending', 'needs_info'];
  const [requests, accounts, parishes, managers, changes, dioceses] = await Promise.all([
    supabase.from('access_request').select('*').in('status', showDecided ? ['approved', 'rejected', 'withdrawn'] : open)
      .order('submitted_at', { ascending: !showDecided }).limit(showDecided ? 50 : 500),
    supabase.from('account').select('*'),
    supabase.from('parish').select('id, name, city, phone, email, website, is_active, address_line, province, postal_code, diocese_id, lat, lng').order('name'),
    supabase.from('parish_manager').select('account_id, parish_id'),
    supabase.from('parish_change_request').select('*').eq('status', 'pending').order('created_at'),
    supabase.from('diocese').select('*').order('name'),
  ]);
  const reqs = must(requests) as AccessRequestRow[];
  const ids = [...new Set(reqs.map((r) => r.account_id))];
  const history = ids.length
    ? (must(await supabase.from('access_request').select('*').in('account_id', ids).order('created_at', { ascending: false })) as AccessRequestRow[])
    : [];
  return {
    requests: reqs,
    history,
    accounts: must(accounts) as AccountRow[],
    parishes: must(parishes) as ParishInfo[],
    managers: must(managers) as Data['managers'],
    changes: must(changes) as ChangeRow[],
    dioceses: must(dioceses) as Diocese[],
  };
}

const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const hostOf = (url: string | null) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '').toLowerCase() : null;
  } catch {
    return null;
  }
};

interface Hint { tone: 'ok' | 'warn' | ''; text: string }

/** How the applicant's email relates to what we know about the parish. */
function emailHints(email: string, parishes: ParishInfo[]): Hint[] {
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  const hints: Hint[] = [];
  for (const p of parishes) {
    const site = hostOf(p.website);
    if (p.email && p.email.toLowerCase() === email.toLowerCase()) hints.push({ tone: 'ok', text: `This is ${p.name}’s own email address on file.` });
    else if (p.email && p.email.split('@')[1]?.toLowerCase() === domain && !FREE_MAIL.test(domain)) hints.push({ tone: 'ok', text: `Same domain as ${p.name}’s email on file (${domain}).` });
    else if (site && site === domain) hints.push({ tone: 'ok', text: `Email domain matches ${p.name}’s website (${site}).` });
    else if (site && site.endsWith(`.${domain}`)) hints.push({ tone: '', text: `Email is on the diocese’s shared domain (${domain}), like ${p.name}’s website. Diocesan staff elsewhere have these too.` });
  }
  if (FREE_MAIL.test(domain)) hints.push({ tone: 'warn', text: `Personal email address (${domain}). Confirm by calling the parish.` });
  else if (!hints.length && parishes.length) hints.push({ tone: 'warn', text: `Email domain (${domain}) doesn’t match the parish’s website or email.` });
  return hints;
}

/** Sign-ups, requests for more parishes, and change requests waiting for an admin. */
export function Requests() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDecided, setShowDecided] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await fetchData(showDecided));
      window.dispatchEvent(new Event(QUEUE_CHANGED));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [showDecided]);
  useEffect(() => void load(), [load]);

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  const pending = data.requests.filter((r) => r.status === 'pending');
  const overdue = pending.filter((r) => daysSince(r.submitted_at) >= OVERDUE_DAYS).length;

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Requests</h1>
          <p className="muted" style={{ margin: 0 }}>
            People asking to manage parishes, and parishes asking us to correct their details. Check with the parish before approving.
          </p>
        </div>
        <label className="check"><input type="checkbox" checked={showDecided} onChange={(e) => setShowDecided(e.target.checked)} /> Show decided</label>
      </div>
      {overdue > 0 && !showDecided && (
        <div className="banner warn">{overdue} request{overdue === 1 ? ' has' : 's have'} waited {OVERDUE_DAYS} days or more.</div>
      )}

      <section className="card">
        <h2>{showDecided ? 'Recently decided' : `Access requests (${data.requests.length})`}</h2>
        {data.requests.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing waiting.</p>}
        {data.requests.map((r) => <AccessRequestCard key={r.id} r={r} data={data} onDone={load} />)}
      </section>

      {!showDecided && (
        <section className="card">
          <h2>Change requests ({data.changes.length})</h2>
          <p className="muted small" style={{ margin: 0 }}>Name, address, map location and diocese, which parishes can’t change themselves.</p>
          {data.changes.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing waiting.</p>}
          {data.changes.map((c) => <ChangeRequestCard key={c.id} c={c} data={data} onDone={load} />)}
        </section>
      )}
    </>
  );
}

function AccessRequestCard({ r, data, onDone }: { r: AccessRequestRow; data: Data; onDone: () => Promise<void> }) {
  const account = data.accounts.find((a) => a.id === r.account_id);
  const parishById = useMemo(() => new Map(data.parishes.map((p) => [p.id, p])), [data.parishes]);
  const asked = r.parish_ids.map((id) => parishById.get(id)).filter((p): p is ParishInfo => !!p);
  const [action, setAction] = useState<'approve' | 'reject' | 'needs_info' | null>(null);
  const [grant, setGrant] = useState<string[]>(r.parish_ids);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!account) return null;

  const age = daysSince(r.submitted_at);
  const overdue = r.status === 'pending' && age >= OVERDUE_DAYS;
  const hints = emailHints(account.email, asked);
  const others = (pid: string) =>
    data.managers.filter((m) => m.parish_id === pid && m.account_id !== account.id)
      .map((m) => data.accounts.find((a) => a.id === m.account_id)).filter((a): a is AccountRow => !!a);
  const samePhone = account.phone ? data.accounts.filter((a) => a.id !== account.id && a.phone && a.phone.replace(/\D/g, '') === account.phone!.replace(/\D/g, '')) : [];
  const sameName = account.full_name ? data.accounts.filter((a) => a.id !== account.id && a.full_name?.trim().toLowerCase() === account.full_name!.trim().toLowerCase()) : [];
  const earlier = data.history.filter((h) => h.account_id === account.id && h.id !== r.id);
  const decided = !['pending', 'needs_info'].includes(r.status);

  const decide = async () => {
    setBusy(true);
    setError(null);
    try {
      must(await supabase.rpc('admin_decide_request', {
        p_request_id: r.id, p_decision: action, p_parish_ids: action === 'approve' ? grant : null, p_message: text || null,
      }));
      await onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={`request-card${overdue ? ' overdue' : ''}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <strong>{account.full_name || account.email}</strong>{' '}
          <span className="muted">· {r.kind === 'organizer' ? 'Group organizer' : account.parish_role ? PARISH_ROLE_LABELS[account.parish_role] : 'Role not given'}</span>
          <div className="small"><a href={`mailto:${account.email}`}>{account.email}</a>{account.phone ? ` · ${account.phone}` : ''}</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="pill">{r.kind === 'signup' ? 'New sign-up' : r.kind === 'organizer' ? 'New sign-up: Catholic group organizer' : 'Existing manager: more parishes'}</span>
          {r.status === 'needs_info' && <span className="pill accent">Waiting for their answer</span>}
          {decided && <span className={`pill ${r.status === 'approved' ? 'ok' : 'bad'}`}>{r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Rejected' : 'Withdrawn'}</span>}
          {!decided && <span className={`pill ${overdue ? 'warn' : ''}`}>{age === 0 ? 'Today' : `Waiting ${age} day${age === 1 ? '' : 's'}`}</span>}
        </div>
      </div>

      {r.message && <blockquote className="report" style={{ margin: 0 }}>“{r.message}”</blockquote>}
      {r.info_question && <div className="small"><strong>We asked:</strong> {r.info_question}<br /><strong>They answered:</strong> {r.info_reply ?? '(not yet)'}</div>}

      {asked.map((p) => {
        const existing = others(p.id);
        return (
          <div key={p.id} className="panel" style={{ gap: 6 }}>
            <div><Link to={`/parish/${p.id}`}><strong>{p.name}</strong></Link>, {p.city}{!p.is_active && <span className="pill"> Hidden</span>}</div>
            <div className="small">
              To check, use our records: {p.phone ? <>phone <a href={`tel:${p.phone}`}>{p.phone}</a></> : 'no phone on file'}
              {p.email ? <> · email <a href={`mailto:${p.email}`}>{p.email}</a></> : ''}
              {p.website ? <> · <a href={p.website} target="_blank" rel="noreferrer">website ↗</a></> : ''}
            </div>
            <div className="small">
              {existing.length
                ? <>Already managed by {existing.map((a) => `${a.full_name || a.email} (${ACCOUNT_STATUS_LABELS[a.status].label.toLowerCase()})`).join(', ')}. They can confirm this person; once emails are on, they’ll be told about this request.</>
                : <span className="muted">No managers yet.</span>}
            </div>
          </div>
        );
      })}
      {r.new_group && (
        <div className="panel" style={{ gap: 6 }}>
          <div><strong>Group:</strong> {r.new_group.name}{r.new_group.city ? `, ${r.new_group.city}` : ''}</div>
          <div className="small">
            {r.new_group.website ? <a href={r.new_group.website} target="_blank" rel="noreferrer">{r.new_group.website} ↗</a> : 'No website given.'}
          </div>
          <div className="small muted">
            Not run by a parish. Before approving, check that it’s a real Catholic group and that this person organizes it:
            its website or social pages, or a call. Once approved, they add the group’s details themselves.
          </div>
        </div>
      )}
      {r.new_parish && (
        <div className="panel" style={{ gap: 6 }}>
          <div><strong>Not listed yet:</strong> {r.new_parish.name}{r.new_parish.city ? `, ${r.new_parish.city}` : ''}</div>
          <div className="small">
            {[r.new_parish.address, r.new_parish.phone, r.new_parish.website].filter(Boolean).join(' · ') || 'No other details.'}
          </div>
          <div className="small">Add it on the <Link to="/parish/new" target="_blank">new parish page</Link> first, then reload this page and include it when approving.</div>
        </div>
      )}

      <ul className="hint-list small">
        {hints.map((h) => <li key={h.text} className={h.tone ? `hint-${h.tone}` : ''}>{h.text}</li>)}
        {samePhone.map((a) => <li key={`p${a.id}`} className="hint-warn">Same phone as {a.full_name || a.email} ({ACCOUNT_STATUS_LABELS[a.status].label.toLowerCase()}).</li>)}
        {sameName.map((a) => <li key={`n${a.id}`} className="hint-warn">Same name as another account: {a.email} ({ACCOUNT_STATUS_LABELS[a.status].label.toLowerCase()}).</li>)}
        {earlier.map((h) => (
          <li key={h.id} className={h.status === 'rejected' ? 'hint-warn' : ''}>
            Earlier request ({when(h.created_at)}): {h.status}{h.decision_reason ? `: “${h.decision_reason}”` : ''}
          </li>
        ))}
      </ul>

      {!decided && (
        action === null ? (
          <div className="row">
            <button onClick={() => setAction('approve')}>Approve…</button>
            <button className="secondary" onClick={() => setAction('needs_info')}>Ask for more information…</button>
            <button className="danger" onClick={() => setAction('reject')}>Reject…</button>
          </div>
        ) : (
          <div className="panel">
            {action === 'approve' && r.kind === 'organizer' && (
              <label className="field"><span>Note <span className="hint">(optional, shown to them)</span></span>
                <input value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            )}
            {action === 'approve' && r.kind !== 'organizer' && (
              <>
                <ParishPicker parishes={data.parishes} value={grant} onChange={setGrant} label="Give access to (remove any you couldn’t confirm)" />
                <label className="field"><span>Note <span className="hint">(optional, shown to them)</span></span>
                  <input value={text} onChange={(e) => setText(e.target.value)} />
                </label>
              </>
            )}
            {action === 'needs_info' && (
              <label className="field">Your question <span className="hint">They’ll see it when they sign in.</span>
                <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Could you send this from the parish office email, or tell us the pastor’s name?" />
              </label>
            )}
            {action === 'reject' && (
              <label className="field">Reason <span className="hint">They’ll see it. They can apply again only if you allow it later.</span>
                <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="We couldn’t confirm with the parish office that you work there." />
              </label>
            )}
            {error && <div className="banner error">{error}</div>}
            <div className="row">
              <button
                className={action === 'reject' ? 'danger' : ''}
                disabled={busy || (action === 'approve' ? r.kind !== 'organizer' && grant.length === 0 : !text.trim())}
                onClick={() => void decide()}
              >
                {busy ? 'Saving…' : action === 'approve' ? (r.kind === 'organizer' ? 'Approve organizer' : `Approve ${grant.length} parish${grant.length === 1 ? '' : 'es'}`) : action === 'reject' ? 'Reject' : 'Send question'}
              </button>
              <button className="secondary" onClick={() => { setAction(null); setText(''); setError(null); }}>Cancel</button>
            </div>
          </div>
        )
      )}
    </div>
  );
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name', address_line: 'Street address', city: 'City', province: 'Province', postal_code: 'Postal code', diocese_id: 'Diocese',
};

function ChangeRequestCard({ c, data, onDone }: { c: ChangeRow; data: Data; onDone: () => Promise<void> }) {
  const parish = data.parishes.find((p) => p.id === c.parish_id);
  const who = data.accounts.find((a) => a.id === c.account_id);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!parish) return null;
  const diocese = (id: unknown) => data.dioceses.find((d) => d.id === id)?.name ?? String(id ?? '—');
  const show = (k: string, v: unknown) => (k === 'diocese_id' ? diocese(v) : v == null || v === '' ? '—' : String(v));
  const age = daysSince(c.created_at);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      must(await supabase.rpc('admin_decide_change', { p_request_id: c.id, p_approve: approve, p_reason: reason || null }));
      await onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={`request-card${age >= OVERDUE_DAYS ? ' overdue' : ''}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <Link to={`/parish/${parish.id}`}><strong>{parish.name}</strong></Link>, {parish.city}
          <div className="small muted">Asked by {who ? who.full_name || who.email : 'a former manager'} · {when(c.created_at)}</div>
        </div>
        <span className={`pill ${age >= OVERDUE_DAYS ? 'warn' : ''}`}>{age === 0 ? 'Today' : `Waiting ${age} day${age === 1 ? '' : 's'}`}</span>
      </div>
      <table>
        <thead><tr><th>Field</th><th>Now</th><th>Asked for</th></tr></thead>
        <tbody>
          {Object.entries(c.changes).filter(([k]) => k !== 'lat' && k !== 'lng').map(([k, v]) => (
            <tr key={k}><td>{FIELD_LABELS[k] ?? k}</td><td>{show(k, parish[k as keyof ParishInfo])}</td><td><strong>{show(k, v)}</strong></td></tr>
          ))}
          {'lat' in c.changes && (
            <tr>
              <td>Map location</td>
              <td>{parish.lat != null ? <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${parish.lat}&mlon=${parish.lng}#map=18/${parish.lat}/${parish.lng}`}>Current pin ↗</a> : '—'}</td>
              <td><a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${c.changes.lat}&mlon=${c.changes.lng}#map=18/${c.changes.lat}/${c.changes.lng}`}><strong>New pin ↗</strong></a></td>
            </tr>
          )}
        </tbody>
      </table>
      {c.message && <blockquote className="report" style={{ margin: 0 }}>“{c.message}”</blockquote>}
      {error && <div className="banner error">{error}</div>}
      {rejecting ? (
        <div className="panel">
          <label className="field">Reason <span className="hint">The parish will see it.</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="row">
            <button className="danger" disabled={busy || !reason.trim()} onClick={() => void decide(false)}>Reject</button>
            <button className="secondary" onClick={() => setRejecting(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button disabled={busy} onClick={() => void decide(true)}>{busy ? 'Saving…' : 'Approve and apply'}</button>
          <button className="danger" onClick={() => setRejecting(true)}>Reject…</button>
        </div>
      )}
    </div>
  );
}
