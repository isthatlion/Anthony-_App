import { useCallback, useEffect, useState } from 'react';
import { EMPTY_REQUEST, ParishRequestFields, requestPayload, requestProblem, type ParishRequest } from '../components/ParishRequestFields';
import { useAuth } from '../lib/auth-context';
import { must, supabase } from '../lib/db';

export interface AccessRequestRow {
  id: string;
  account_id: string;
  kind: 'signup' | 'more_parishes' | 'organizer';
  parish_ids: string[];
  new_parish: { name: string; address?: string; city?: string; website?: string; phone?: string } | null;
  /** Organizer sign-ups: the group they want to list. */
  new_group: { name: string; city?: string; website?: string } | null;
  message: string | null;
  status: 'pending_email_verification' | 'pending' | 'needs_info' | 'approved' | 'rejected' | 'withdrawn';
  info_question: string | null;
  info_reply: string | null;
  approved_parish_ids: string[] | null;
  decision_reason: string | null;
  decided_at: string | null;
  submitted_at: string;
  created_at: string;
}

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

/** The signed-in person's own requests, with the names of the parishes involved. */
export function useMyRequests() {
  const [requests, setRequests] = useState<AccessRequestRow[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const load = useCallback(async () => {
    const rows = must(await supabase.from('access_request').select('*').order('created_at', { ascending: false })) as AccessRequestRow[];
    const ids = [...new Set(rows.flatMap((r) => [...r.parish_ids, ...(r.approved_parish_ids ?? [])]))];
    if (ids.length) {
      const { data } = await supabase.from('parish').select('id, name, city').in('id', ids);
      setNames(new Map((data ?? []).map((p: { id: string; name: string; city: string }) => [p.id, `${p.name}, ${p.city}`])));
    }
    setRequests(rows);
  }, []);
  useEffect(() => void load(), [load]);
  return { requests, names, load };
}

const STATUS: Record<AccessRequestRow['status'], { label: string; tone: string }> = {
  pending_email_verification: { label: 'Confirm your email', tone: '' },
  pending: { label: 'Waiting for review', tone: 'warn' },
  needs_info: { label: 'We have a question', tone: 'accent' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Not approved', tone: 'bad' },
  withdrawn: { label: 'Withdrawn', tone: '' },
};

/** One request: what was asked, where it stands, and (if we asked) a place to answer. */
export function RequestCard({ r, names, onChange }: { r: AccessRequestRow; names: Map<string, string>; onChange: () => Promise<void> }) {
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = [
    ...r.parish_ids.map((id) => names.get(id) ?? 'A parish'),
    ...(r.new_parish ? [`${r.new_parish.name}${r.new_parish.city ? `, ${r.new_parish.city}` : ''} (not listed yet)`] : []),
    ...(r.new_group ? [`${r.new_group.name}${r.new_group.city ? `, ${r.new_group.city}` : ''}`] : []),
  ];
  const status = STATUS[r.status];
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{r.kind === 'more_parishes' ? 'Request for another parish' : 'Request for access'} · {when(r.created_at)}</strong>
        <span className={`pill ${status.tone}`}>{status.label}</span>
      </div>
      <ul style={{ margin: 0 }}>{asked.map((a) => <li key={a}>{a}</li>)}</ul>
      {r.status === 'approved' && r.approved_parish_ids && r.approved_parish_ids.length < asked.length && (
        <p className="small" style={{ margin: 0 }}>Approved for: {r.approved_parish_ids.map((id) => names.get(id)).join('; ')}.</p>
      )}
      {r.decision_reason && <p className="small" style={{ margin: 0 }}>{r.status === 'rejected' ? 'Reason' : 'Note'}: {r.decision_reason}</p>}
      {r.status === 'needs_info' && (
        <div className="panel">
          <strong>Our question</strong>
          <p style={{ margin: 0 }}>{r.info_question}</p>
          <label className="field">Your answer
            <textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
          </label>
          {error && <div className="banner error">{error}</div>}
          <div className="row">
            <button disabled={busy || !reply.trim()} onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                must(await supabase.rpc('answer_request', { p_request_id: r.id, p_reply: reply }));
                setReply('');
                await onChange();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}>{busy ? 'Sending…' : 'Send answer'}</button>
          </div>
        </div>
      )}
      {r.status === 'pending' && r.info_reply && <p className="small muted" style={{ margin: 0 }}>Your answer: {r.info_reply}</p>}
    </div>
  );
}

/** Ask for parishes: managers wanting another parish, or a rejected person allowed to apply again. */
export function RequestParishesForm({ exclude, onSent }: { exclude: string[]; onSent: () => Promise<void> }) {
  const [request, setRequest] = useState<ParishRequest>(EMPTY_REQUEST);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const problem = requestProblem(request);
        setError(problem);
        if (problem) return;
        setBusy(true);
        try {
          const p = requestPayload(request);
          must(await supabase.rpc('request_parishes', { p_parish_ids: p.parish_ids, p_new_parish: p.new_parish, p_message: p.message }));
          setRequest(EMPTY_REQUEST);
          await onSent();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <ParishRequestFields value={request} onChange={setRequest} exclude={exclude} messageLabel="Your role there, and anything that helps us check" />
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="row"><button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button></div>
    </form>
  );
}

/** A manager's page for asking for more parishes (/request). */
export function RequestAccess() {
  const { access, refresh } = useAuth();
  const { requests, names, load } = useMyRequests();
  const [sent, setSent] = useState(false);
  if (!requests) return <p className="muted">Loading…</p>;
  const open = requests.some((r) => r.status === 'pending' || r.status === 'needs_info');
  return (
    <>
      <h1>Request access to another parish</h1>
      {sent && <div className="banner ok" role="status">Thank you. We’ll check with the parish and let you know, usually within a few days.</div>}
      <section className="card">
        {open ? (
          <p style={{ margin: 0 }}>You have a request waiting. You can send another once it’s decided.</p>
        ) : (
          <RequestParishesForm exclude={(access.parishes ?? []).map((p) => p.id)} onSent={async () => { setSent(true); await load(); }} />
        )}
      </section>
      {requests.length > 0 && (
        <section className="card">
          <h2>Your requests</h2>
          {requests.map((r) => <RequestCard key={r.id} r={r} names={names} onChange={async () => { await load(); await refresh(); }} />)}
        </section>
      )}
    </>
  );
}
