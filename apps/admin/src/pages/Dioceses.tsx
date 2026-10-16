import { useEffect, useState } from 'react';
import { must, slugify, supabase, type Diocese, type DioceseKind, type Rite } from '../lib/db';
import { RITE_LABELS } from '../lib/labels';

/** Canadian zones are all under America/; any IANA zone could be added here later. */
const ZONES = Intl.supportedValuesOf('timeZone').filter((z) => z.startsWith('America/'));

const KINDS: Record<DioceseKind, string> = {
  archdiocese: 'Archdiocese',
  diocese: 'Diocese',
  eparchy: 'Eparchy (Eastern Catholic)',
  archeparchy: 'Archeparchy (Eastern Catholic)',
  exarchate: 'Exarchate (Eastern Catholic)',
  ordinariate: 'Ordinariate',
};

type Row = Diocese & { parish: { count: number }[] };
type Draft = Pick<Diocese, 'name' | 'timezone' | 'directory_url' | 'kind' | 'rite'>;

const blank: Draft = { name: '', timezone: 'America/Toronto', directory_url: null, kind: 'diocese', rite: 'ROMAN' };

/** Shared by "Add a diocese" and "Edit". */
function DioceseForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  submitLabel: string;
  onSubmit: (d: Draft) => Promise<void>;
  onCancel?: () => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  return (
    <form
      className="stack"
      style={{ gap: 14 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const name = d.name.trim();
        const url = d.directory_url?.trim() || null;
        if (!name) return setError('Enter the diocese’s name.');
        if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return setError('The directory link must be a full web address starting with https://');
        setSaving(true);
        setError(null);
        try {
          await onSubmit({ ...d, name, directory_url: url });
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className="grid2">
        <label className="field">Name <input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Diocese of Hamilton" required /></label>
        <label className="field">
          Type
          <select value={d.kind} onChange={(e) => set('kind', e.target.value as DioceseKind)}>
            {Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className="grid2">
        <label className="field">
          Rite <span className="hint">New parishes start with this rite</span>
          <select value={d.rite} onChange={(e) => set('rite', e.target.value as Rite)}>
            {Object.entries(RITE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          Time zone
          <select value={d.timezone} onChange={(e) => set('timezone', e.target.value)}>
            {ZONES.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        Parish directory link <span className="hint">The diocese’s own list of parishes</span>
        <input type="url" value={d.directory_url ?? ''} onChange={(e) => set('directory_url', e.target.value)} placeholder="https://…" />
      </label>
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="row">
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function Dioceses() {
  const [list, setList] = useState<Row[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [addKey, setAddKey] = useState(0);
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const fetchList = async () => must(await supabase.from('diocese').select('*, parish(count)').order('name')) as Row[];
  const load = async () => setList(await fetchList());

  useEffect(() => {
    let live = true;
    fetchList()
      .then((l) => live && setList(l))
      .catch((e: Error) => live && setMessage({ text: e.message, tone: 'error' }));
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <h1>Dioceses</h1>
      {message && <div className={`banner ${message.tone}`} role="status">{message.text}</div>}

      <div className="card">
        {list.map((d) =>
          editing === d.id ? (
            <div key={d.id} className="panel">
              <h3>Edit {d.name}</h3>
              <DioceseForm
                initial={{ name: d.name, timezone: d.timezone, directory_url: d.directory_url, kind: d.kind, rite: d.rite }}
                submitLabel="Save changes"
                onCancel={() => setEditing(null)}
                onSubmit={async (draft) => {
                  // The short name (slug) stays the same, so existing links keep working.
                  must(await supabase.from('diocese').update(draft).eq('id', d.id));
                  setEditing(null);
                  setMessage({ text: `Saved changes to ${draft.name}.`, tone: 'ok' });
                  await load();
                }}
              />
            </div>
          ) : (
            <div key={d.id} className="service">
              <div style={{ flex: 1 }}>
                <strong>{d.name}</strong>
                <div className="small muted">
                  {KINDS[d.kind]} · {RITE_LABELS[d.rite]} · {d.timezone} · {d.parish[0]?.count ?? 0} parishes
                </div>
                <div className="small">
                  {d.directory_url ? (
                    <a href={d.directory_url} target="_blank" rel="noreferrer">{d.directory_url}</a>
                  ) : (
                    <span className="muted">No directory link</span>
                  )}
                </div>
              </div>
              <button className="secondary" onClick={() => setEditing(d.id)} disabled={editing !== null}>Edit</button>
            </div>
          ),
        )}
      </div>

      <section className="card">
        <h2>Add a diocese</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Add the diocese first, then its parishes. Parishes in any city or town can be added; the app finds whatever is near the user.
        </p>
        <DioceseForm
          key={addKey}
          initial={blank}
          submitLabel="Add diocese"
          onSubmit={async (draft) => {
            must(await supabase.from('diocese').insert({ ...draft, slug: slugify(draft.name) }));
            setAddKey((k) => k + 1); // clears the form
            setMessage({ text: `${draft.name} added. You can now add its parishes.`, tone: 'ok' });
            await load();
          }}
        />
      </section>
    </>
  );
}
