import { useCallback, useEffect, useState } from 'react';
import { must, supabase, type Diocese } from '../lib/db';
import { MapPicker } from './MapPicker';

interface Current {
  name: string;
  address_line: string;
  city: string;
  province: string;
  postal_code: string | null;
  diocese_id: string;
  lat: number | null;
  lng: number | null;
}

interface ChangeRequestRow {
  id: string;
  changes: Record<string, string | number>;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  decision_reason: string | null;
  created_at: string;
}

const LABELS: Record<string, string> = {
  name: 'name', address_line: 'street address', city: 'city', province: 'province', postal_code: 'postal code',
  diocese_id: 'diocese', lat: 'map location',
};

/**
 * Parish managers can't change the parish's name, address, map location or diocese directly
 * (they identify the parish); they ask, and an admin applies it.
 */
export function ChangeRequests({ parishId, current, dioceses }: {
  parishId: string;
  current: Current;
  dioceses: Diocese[];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Current>(current);
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState<ChangeRequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('parish_change_request').select('id, changes, status, decision_reason, created_at')
      .eq('parish_id', parishId).order('created_at', { ascending: false }).limit(10);
    setRows((data ?? []) as ChangeRequestRow[]);
  }, [parishId]);
  useEffect(() => void load(), [load]);

  const changed = (): Record<string, string | number> => {
    const c: Record<string, string | number> = {};
    for (const k of ['name', 'address_line', 'city', 'province', 'postal_code', 'diocese_id'] as const) {
      const v = (draft[k] ?? '').toString().trim();
      if (v && v !== (current[k] ?? '').toString().trim()) c[k] = v;
    }
    if (draft.lat != null && draft.lng != null && (draft.lat !== current.lat || draft.lng !== current.lng)) {
      c.lat = draft.lat;
      c.lng = draft.lng;
    }
    return c;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = changed();
    if (!Object.keys(c).length) return setError('Change at least one detail first.');
    setBusy(true);
    setError(null);
    try {
      must(await supabase.rpc('request_parish_change', { p_parish_id: parishId, p_changes: c, p_message: message || null }));
      setOpen(false);
      setSent(true);
      setMessage('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof Current>(k: K, v: Current[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const describe = (c: Record<string, unknown>) =>
    Object.keys(c).filter((k) => k !== 'lng').map((k) => LABELS[k] ?? k).join(', ');

  return (
    <div className="stack">
      {sent && <div className="banner ok" role="status">Thank you. We’ll check and update it, usually within a few days.</div>}
      {rows.map((r) => (
        <div key={r.id} className="small">
          {new Date(r.created_at).toLocaleDateString()} · asked to change the {describe(r.changes)}:{' '}
          <span className={`pill ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}`}>
            {r.status === 'pending' ? 'Waiting' : r.status === 'approved' ? 'Done' : r.status === 'rejected' ? 'Not changed' : 'Withdrawn'}
          </span>
          {r.decision_reason ? ` ${r.decision_reason}` : ''}
        </div>
      ))}
      {!open ? (
        <div className="row">
          <button type="button" className="secondary" onClick={() => { setDraft(current); setOpen(true); setSent(false); }}>
            Ask to change the name, address, map location or diocese
          </button>
        </div>
      ) : (
        <form className="panel" onSubmit={submit}>
          <strong>What should it be?</strong>
          <p className="small muted" style={{ margin: 0 }}>Change only what’s wrong. Our team checks it, then updates the app.</p>
          <label className="field">Parish name <input value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={200} /></label>
          <div className="grid2">
            <label className="field">Street address <input value={draft.address_line} onChange={(e) => set('address_line', e.target.value)} maxLength={300} /></label>
            <label className="field">City or town <input value={draft.city} onChange={(e) => set('city', e.target.value)} maxLength={100} /></label>
          </div>
          <div className="grid2">
            <label className="field">Postal code <input value={draft.postal_code ?? ''} onChange={(e) => set('postal_code', e.target.value.toUpperCase())} maxLength={10} /></label>
            <label className="field">Diocese
              <select value={draft.diocese_id} onChange={(e) => set('diocese_id', e.target.value)}>
                {dioceses.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          </div>
          {draft.lat != null && draft.lng != null && (
            <div className="stack">
              <span className="small" style={{ fontWeight: 600 }}>Map location <span className="muted" style={{ fontWeight: 400 }}>(drag the pin onto the church if it’s wrong)</span></span>
              <MapPicker lat={draft.lat} lng={draft.lng} onChange={(la, ln) => setDraft((d) => ({ ...d, lat: Math.round(la * 1e6) / 1e6, lng: Math.round(ln * 1e6) / 1e6 }))} />
            </div>
          )}
          <label className="field"><span>Note for our team <span className="hint">(optional)</span></span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="We moved to a new church building in September." />
          </label>
          {error && <div className="banner error" role="alert">{error}</div>}
          <div className="row">
            <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send change request'}</button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
