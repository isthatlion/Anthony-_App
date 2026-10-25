import { ARCHTORONTO } from '@parish/shared/readers/archtoronto';
import { formatDate } from '@parish/shared/display';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { must, slugify, supabase, type Diocese, type DioceseKind, type Rite } from '../lib/db';

/** Directory hosts the indexer has a reader for (see workers/ingest/src/indexer.ts). */
const READABLE_HOSTS = [...ARCHTORONTO.hosts];

function hasReader(url: string | null): boolean {
  if (!url) return false;
  try {
    return READABLE_HOSTS.includes(new URL(url).host);
  } catch {
    return false;
  }
}

interface IndexRun {
  id: number;
  diocese_id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  requested_at: string;
  finished_at: string | null;
  error: string | null;
  /** Queued for over a minute: the indexer probably isn't running. Set while polling. */
  stuck?: boolean;
  summary: {
    pagesRead: number; parishesSeen: number; parishesAdded: number; timesAdded: number; timesChanged: number;
    timesUnchanged: number; skippedChecked: number; noTimesListed: number; missingFromDirectory: string[];
  } | null;
}

/** "Index now" and the result of the last run, for one diocese. */
function IndexPanel({ diocese, run, onQueued }: { diocese: Diocese; run: IndexRun | undefined; onQueued: () => void }) {
  const [busy, setBusy] = useState(false);
  const active = run && (run.status === 'queued' || run.status === 'running');
  const s = run?.summary;
  if (!hasReader(diocese.directory_url)) {
    return (
      <p className="small muted" style={{ margin: 0 }}>
        {diocese.directory_url
          ? 'No reader for this directory yet. Each diocese’s directory is built differently, so one has to be written before it can be indexed.'
          : 'Add a directory link to index this diocese.'}
      </p>
    );
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row">
        <button
          className="secondary"
          disabled={busy || !!active}
          onClick={async () => {
            setBusy(true);
            try {
              must(await supabase.from('directory_index_run').insert({ diocese_id: diocese.id }));
              onQueued();
            } finally {
              setBusy(false);
            }
          }}
        >
          {active ? (run!.status === 'queued' ? 'Waiting for the indexer…' : 'Indexing… (about a minute)') : 'Index now'}
        </button>
        {run && !active && (
          <span className="small muted">Last run {formatDate(run.requested_at)}: {run.status === 'done' ? 'finished' : 'failed'}</span>
        )}
      </div>
      {run?.stuck && (
        <div className="banner warn small">The indexer doesn’t seem to be running. On the Mac, run <code>npm run indexer</code>.</div>
      )}
      {run?.status === 'failed' && <div className="banner error small">{run.error}</div>}
      {run?.status === 'done' && s && (
        <div className="banner ok small">
          Read {s.pagesRead} pages, {s.parishesSeen} parishes: {s.parishesAdded} new parishes, {s.timesAdded} times added,{' '}
          {s.timesChanged} times updated, {s.timesUnchanged} unchanged. {s.skippedChecked} parishes skipped because a person has
          checked their times{s.noTimesListed ? `; ${s.noTimesListed} list no times` : ''}.
          {s.missingFromDirectory.length > 0 && (
            <div>No longer in the directory (not removed): {s.missingFromDirectory.join(', ')}.</div>
          )}
          <div>New times appear in the app with a “from the diocesan directory” caution until checked in <a href="/checks?tab=missing">Checks</a>.</div>
        </div>
      )}
    </div>
  );
}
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
type Draft = Pick<Diocese, 'name' | 'timezone' | 'directory_url' | 'kind' | 'rite' | 'parent_id' | 'region' | 'website'>;

const blank: Draft = { name: '', timezone: 'America/Toronto', directory_url: null, kind: 'diocese', rite: 'ROMAN', parent_id: null, region: null, website: null };
const REGIONS = ['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU'];

/** Shared by "Add a diocese" and "Edit". */
function DioceseForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  parents,
}: {
  initial: Draft;
  /** Archdioceses (and archeparchies) it can belong to. */
  parents: Diocese[];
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
        const site = d.website?.trim() || null;
        if (site && !/^https?:\/\/\S+\.\S+/.test(site)) return setError('The website must be a full web address starting with https://');
        if (!name) return setError('Enter the diocese’s name.');
        if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return setError('The directory link must be a full web address starting with https://');
        setSaving(true);
        setError(null);
        try {
          await onSubmit({ ...d, name, directory_url: url, website: site });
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
      <div className="grid2">
        <label className="field">
          Part of <span className="hint">The archdiocese it belongs to, if any</span>
          <select value={d.parent_id ?? ''} onChange={(e) => set('parent_id', e.target.value || null)}>
            <option value="">— None (it is an archdiocese, or reports to Rome) —</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field">
          Province or territory
          <select value={d.region ?? ''} onChange={(e) => set('region', e.target.value || null)}>
            <option value="">—</option>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        Website <span className="hint">(optional)</span>
        <input type="url" value={d.website ?? ''} onChange={(e) => set('website', e.target.value)} placeholder="https://…" />
      </label>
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
  const [runs, setRuns] = useState<Record<string, IndexRun>>({});
  const [runTick, setRunTick] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [addKey, setAddKey] = useState(0);
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const fetchList = async () => must(await supabase.from('diocese').select('*, parish(count)').order('name')) as Row[];
  // As a tree: each top-level diocese followed by those that belong to it.
  const tops = list.filter((d) => !d.parent_id || !list.some((p) => p.id === d.parent_id));
  const ordered = tops.flatMap((t) => [t, ...list.filter((c) => c.parent_id === t.id)]);
  const parents = tops.filter((d) => d.kind === 'archdiocese' || d.kind === 'archeparchy');
  const load = async () => setList(await fetchList());

  // Latest indexing run per diocese; polls while one is queued or running.
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const poll = async () => {
      const rows = must(await supabase.from('directory_index_run').select('*').order('requested_at', { ascending: false }).limit(50)) as IndexRun[];
      if (!live) return;
      const latest: Record<string, IndexRun> = {};
      const now = Date.now();
      for (const r of rows) {
        if (!latest[r.diocese_id]) latest[r.diocese_id] = { ...r, stuck: r.status === 'queued' && now - Date.parse(r.requested_at) > 60_000 };
      }
      setRuns(latest);
      if (Object.values(latest).some((r) => r.status === 'queued' || r.status === 'running')) {
        timer = window.setTimeout(() => void poll(), 3000);
      } else if (runTick > 0) {
        void load();
      }
    };
    void poll();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [runTick]); // eslint-disable-line react-hooks/exhaustive-deps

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
      <div className="card-head">
        <div>
          <h1>Dioceses</h1>
          <p className="muted" style={{ margin: 0 }}>Each archdiocese with the dioceses that belong to it.</p>
        </div>
        <Link to="/import" className="button">Import parishes</Link>
      </div>
      {message && <div className={`banner ${message.tone}`} role="status">{message.text}</div>}

      <div className="card">
        {ordered.map((d) =>
          editing === d.id ? (
            <div key={d.id} className="panel">
              <h3>Edit {d.name}</h3>
              <DioceseForm
                initial={{ name: d.name, timezone: d.timezone, directory_url: d.directory_url, kind: d.kind, rite: d.rite, parent_id: d.parent_id, region: d.region, website: d.website }}
                parents={parents.filter((p) => p.id !== d.id)}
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
            <div key={d.id} className={`service${d.parent_id ? ' diocese-child' : ''}`} style={{ flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 280 }}>
                <strong>{d.parent_id ? '↳ ' : ''}{d.name}</strong>
                <div className="small muted">
                  {KINDS[d.kind]} · {RITE_LABELS[d.rite]}{d.region ? ` · ${d.region}` : ''} · {d.parish[0]?.count ?? 0} parishes
                  {d.website ? <> · <a href={d.website} target="_blank" rel="noreferrer">website ↗</a></> : null}
                </div>
                <div className="small" style={{ marginBottom: 8 }}>
                  {d.directory_url ? (
                    <a href={d.directory_url} target="_blank" rel="noreferrer">{d.directory_url}</a>
                  ) : (
                    <span className="muted">No directory link</span>
                  )}
                </div>
                <IndexPanel diocese={d} run={runs[d.id]} onQueued={() => setRunTick((t) => t + 1)} />
              </div>
              <div className="stack" style={{ justifyItems: 'end', gap: 8, maxWidth: 520 }}>
                <div className="row" style={{ gap: 6 }}>
                  <Link to={`/import?diocese=${d.id}`} className="button secondary">Import parishes</Link>
                  <button className="secondary" onClick={() => setEditing(d.id)} disabled={editing !== null}>Edit</button>
                </div>
              </div>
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
          parents={parents}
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
