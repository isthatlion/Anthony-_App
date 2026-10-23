import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { inviteLink, must, supabase, type AccountRow, type InviteRow, type ParishRole } from '../lib/db';
import { ACCOUNT_STATUS_LABELS, PARISH_ROLE_LABELS } from '../lib/labels';

export interface ParishOption {
  id: string;
  name: string;
  city: string;
}

interface Data {
  accounts: AccountRow[];
  assignments: { account_id: string; parish_id: string }[];
  invites: InviteRow[];
  parishes: ParishOption[];
}

async function fetchData(): Promise<Data> {
  const [accounts, assignments, invites, parishes] = await Promise.all([
    supabase.from('account').select('*').order('created_at', { ascending: false }),
    supabase.from('parish_manager').select('account_id, parish_id'),
    supabase.from('account_invite').select('id, account_id, created_at, expires_at, used_at, revoked_at').order('created_at', { ascending: false }),
    supabase.from('parish').select('id, name, city').order('name'),
  ]);
  return {
    accounts: must(accounts) as AccountRow[],
    assignments: must(assignments) as Data['assignments'],
    invites: must(invites) as InviteRow[],
    parishes: must(parishes) as ParishOption[],
  };
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'invited', label: 'Invited' },
  { key: 'pending_review', label: 'Waiting for review' },
  { key: 'deactivated', label: 'Deactivated' },
  { key: 'rejected', label: 'Rejected' },
] as const;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—');

/** Parish managers and admins: create accounts with an invite link, assign parishes, deactivate. */
export function Accounts() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const filter = params.get('status') ?? 'all';
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(params.get('account'));
  const [link, setLink] = useState<{ accountId: string; url: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await fetchData());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const parishName = useMemo(() => new Map(data?.parishes.map((p) => [p.id, `${p.name}, ${p.city}`]) ?? []), [data]);

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;

  const parishesOf = (id: string) => data.assignments.filter((a) => a.account_id === id).map((a) => a.parish_id);
  const latestInvite = (id: string) => data.invites.find((i) => i.account_id === id);
  const q = query.trim().toLowerCase();
  const shown = data.accounts.filter(
    (a) =>
      (filter === 'all' || a.status === filter) &&
      (!q || [a.email, a.full_name ?? '', ...parishesOf(a.id).map((p) => parishName.get(p) ?? '')].some((s) => s.toLowerCase().includes(q))),
  );
  const count = (k: string) => (k === 'all' ? data.accounts.length : data.accounts.filter((a) => a.status === k).length);

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Accounts</h1>
          <p className="muted" style={{ margin: 0 }}>Parish managers keep their own parish’s times up to date. Admins can change everything.</p>
        </div>
        {!adding && <button onClick={() => { setAdding(true); setLink(null); }}>+ Add an account</button>}
      </div>

      {adding && (
        <NewAccount
          parishes={data.parishes}
          onCancel={() => setAdding(false)}
          onCreated={async (accountId, token) => {
            setAdding(false);
            setLink({ accountId, url: inviteLink(token) });
            setOpen(accountId);
            await load();
          }}
        />
      )}

      <section className="card">
        <div className="row">
          <div className="days" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <label key={f.key} className={filter === f.key ? 'on' : ''}>
                <input type="radio" checked={filter === f.key} onChange={() => setParams(f.key === 'all' ? {} : { status: f.key })} />
                {f.label} ({count(f.key)})
              </label>
            ))}
          </div>
          <input type="search" placeholder="Search name, email or parish" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        </div>

        {shown.length === 0 && <p className="muted">No accounts here.</p>}
        {shown.map((a) => (
          <AccountItem
            key={a.id}
            account={a}
            parishIds={parishesOf(a.id)}
            parishName={parishName}
            parishes={data.parishes}
            invite={latestInvite(a.id)}
            open={open === a.id}
            onToggle={() => setOpen(open === a.id ? null : a.id)}
            link={link?.accountId === a.id ? link.url : null}
            onLink={(url) => setLink({ accountId: a.id, url })}
            onChange={load}
          />
        ))}
      </section>
    </>
  );
}

function AccountItem({
  account: a, parishIds, parishName, parishes, invite, open, onToggle, link, onLink, onChange,
}: {
  account: AccountRow;
  parishIds: string[];
  parishName: Map<string, string>;
  parishes: ParishOption[];
  invite: InviteRow | undefined;
  open: boolean;
  onToggle: () => void;
  link: string | null;
  onLink: (url: string) => void;
  onChange: () => Promise<void>;
}) {
  const { access } = useAuth();
  const [editingParishes, setEditingParishes] = useState<string[] | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const status = ACCOUNT_STATUS_LABELS[a.status];
  const expired = invite && !invite.used_at && !invite.revoked_at && new Date(invite.expires_at) < new Date();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="service" style={{ flexDirection: 'column', gap: 10 }}>
      <button className="quiet account-head" onClick={onToggle} aria-expanded={open}>
        <span style={{ flex: 1, textAlign: 'left' }}>
          <strong style={{ color: 'var(--text)' }}>{a.full_name || a.email}</strong>
          {a.full_name && <span className="muted"> · {a.email}</span>}
          <br />
          <span className="small muted">
            {a.role === 'admin'
              ? 'Admin · all parishes'
              : `${a.parish_role ? `${PARISH_ROLE_LABELS[a.parish_role]} · ` : ''}${parishIds.map((p) => parishName.get(p)).join('; ') || 'No parishes'}`}
          </span>
        </span>
        <span className={`pill ${status.tone}`}>{status.label}</span>
        {a.status === 'invited' && expired && <span className="pill warn">Link expired</span>}
      </button>

      {open && (
        <div className="stack" style={{ width: '100%' }}>
          {link && <InviteLinkBox url={link} />}
          <div className="small muted">
            Added {when(a.created_at)} · Last sign-in {when(a.last_login_at)}
            {a.phone ? ` · ${a.phone}` : ''}
            {a.status === 'invited' && invite && !invite.revoked_at ? ` · Invite link ${expired ? 'expired' : 'works until'} ${when(invite.expires_at)}` : ''}
          </div>
          {a.status_reason && <div className="small">Reason: {a.status_reason}</div>}

          {a.role === 'parish_manager' && (
            editingParishes ? (
              <div className="panel">
                <ParishPicker parishes={parishes} value={editingParishes} onChange={setEditingParishes} />
                <div className="row">
                  <button disabled={busy || editingParishes.length === 0} onClick={() => run(async () => {
                    must(await supabase.rpc('admin_set_parishes', { p_account_id: a.id, p_parish_ids: editingParishes }));
                    setEditingParishes(null);
                  })}>Save parishes</button>
                  <button className="secondary" onClick={() => setEditingParishes(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <ul style={{ margin: 0 }}>
                {parishIds.map((p) => <li key={p}><Link to={`/parish/${p}`}>{parishName.get(p)}</Link></li>)}
              </ul>
            )
          )}

          {deactivating && (
            <div className="panel" style={{ borderColor: 'var(--danger)' }}>
              <strong>Deactivate {a.full_name || a.email}?</strong>
              <p className="small" style={{ margin: 0 }}>
                They won’t be able to change anything{a.status === 'invited' ? ', and their invite link stops working' : ''}. Their past edits stay, and you can reactivate them later.
              </p>
              <label className="field"><span>Reason <span className="hint">(optional, kept with the account)</span></span>
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Left the parish office" autoFocus />
              </label>
              <div className="row">
                <button className="danger" disabled={busy} onClick={() => run(async () => {
                  must(await supabase.rpc('admin_set_account_status', { p_account_id: a.id, p_active: false, p_reason: reason }));
                  setDeactivating(false);
                  setReason('');
                })}>{busy ? 'Deactivating…' : 'Deactivate'}</button>
                <button className="secondary" onClick={() => { setDeactivating(false); setReason(''); }}>Cancel</button>
              </div>
            </div>
          )}

          {error && <div className="banner error">{error}</div>}
          <div className="row">
            {a.role === 'parish_manager' && !editingParishes && (
              <button className="secondary" onClick={() => setEditingParishes(parishIds)}>Change parishes</button>
            )}
            {a.status === 'invited' && (
              <button className="secondary" disabled={busy} onClick={() => run(async () => {
                const token = must(await supabase.rpc('admin_resend_invite', { p_account_id: a.id })) as string;
                onLink(inviteLink(token));
              })}>New invite link (7 days)</button>
            )}
            {a.id !== access.account_id && (a.status === 'deactivated' ? (
              <button className="secondary" disabled={busy} onClick={() => run(async () => {
                must(await supabase.rpc('admin_set_account_status', { p_account_id: a.id, p_active: true }));
              })}>Reactivate</button>
            ) : a.status === 'active' || a.status === 'invited' ? (
              !deactivating && <button className="danger" disabled={busy} onClick={() => setDeactivating(true)}>Deactivate</button>
            ) : null)}
          </div>
        </div>
      )}
    </div>
  );
}

/** The invite link, shown right after it's made. Emails arrive in a later phase; until then, send it yourself. */
function InviteLinkBox({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="banner ok stack">
      <strong>Invite link (works for 7 days, once)</strong>
      <code style={{ overflowWrap: 'anywhere' }}>{url}</code>
      <span className="small">
        Send this link to the person by email. It’s shown only now; if it’s lost, make a new one. They choose their own password.
      </span>
      <div className="row">
        <button type="button" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); }}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  );
}

function NewAccount({ parishes, onCancel, onCreated }: {
  parishes: ParishOption[];
  onCancel: () => void;
  onCreated: (accountId: string, token: string) => Promise<void>;
}) {
  const [role, setRole] = useState<'parish_manager' | 'admin'>('parish_manager');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [parishRole, setParishRole] = useState<ParishRole>('parish_secretary');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'parish_manager' && selected.length === 0) return setError('Choose at least one parish.');
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('admin_create_account', {
      p_email: email, p_full_name: fullName, p_parish_role: role === 'admin' ? null : parishRole,
      p_parish_ids: role === 'admin' ? [] : selected, p_role: role, p_phone: phone || null,
    });
    setBusy(false);
    if (err) return setError(err.message);
    const r = data as { account_id: string; token: string };
    await onCreated(r.account_id, r.token);
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Add an account</h2>
      <div className="row">
        <label className="check"><input type="radio" checked={role === 'parish_manager'} onChange={() => setRole('parish_manager')} /> Parish manager</label>
        <label className="check"><input type="radio" checked={role === 'admin'} onChange={() => setRole('admin')} /> Admin (our team: every parish, two-step sign-in required)</label>
      </div>
      <div className="grid2">
        <label className="field">Name <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Maria Santos" required /></label>
        <label className="field">Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="office@stmary.ca" required /></label>
      </div>
      {role === 'parish_manager' && (
        <>
          <div className="grid2">
            <label className="field">Role at the parish
              <select value={parishRole} onChange={(e) => setParishRole(e.target.value as ParishRole)}>
                {Object.entries(PARISH_ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="field"><span>Phone <span className="hint">(optional)</span></span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
          </div>
          <ParishPicker parishes={parishes} value={selected} onChange={setSelected} />
        </>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        You’ll get an invite link to send them. It works for 7 days. They set their own password; we never see it.
      </p>
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account and invite link'}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** Choose one or more parishes by typing part of the name or city. */
export function ParishPicker({ parishes, value, onChange }: { parishes: ParishOption[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const matches = term
    ? parishes.filter((p) => !value.includes(p.id) && `${p.name} ${p.city}`.toLowerCase().includes(term)).slice(0, 8)
    : [];
  const byId = new Map(parishes.map((p) => [p.id, p]));
  return (
    <div className="stack">
      <span className="small" style={{ fontWeight: 600 }}>Parishes</span>
      <div className="row" style={{ gap: 6 }}>
        {value.length === 0 && <span className="small muted">None chosen yet.</span>}
        {value.map((id) => (
          <span key={id} className="pill accent">
            {byId.get(id)?.name}, {byId.get(id)?.city}{' '}
            <button type="button" className="quiet" style={{ padding: '0 4px' }} aria-label={`Remove ${byId.get(id)?.name}`}
              onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
          </span>
        ))}
      </div>
      <input type="search" placeholder="Type a parish name or city to add it" value={q} onChange={(e) => setQ(e.target.value)} />
      {matches.map((p) => (
        <button key={p.id} type="button" className="quiet" style={{ justifySelf: 'start' }} onClick={() => { onChange([...value, p.id]); setQ(''); }}>
          + {p.name}, {p.city}
        </button>
      ))}
    </div>
  );
}
