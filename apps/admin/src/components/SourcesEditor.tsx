import { formatDate } from '@parish/shared/display';
import { bulletinCandidates } from '@parish/shared/sources';
import { useState } from 'react';
import { must, supabase, type SourceKind, type SourceRow } from '../lib/db';
import { HEALTH_LABELS, SOURCE_KIND_LABELS } from '../lib/labels';

/** Where to check this parish: bulletin (link or dated pattern), schedule page, directory entry. */
const MANAGER_KINDS: SourceKind[] = ['bulletin_pdf', 'bulletin_listing', 'website_schedule', 'website'];

/** `forManager`: the parish's own view, limited to the links a parish manager may keep up to date. */
export function SourcesEditor({ parishId, sources, onChange, forManager }: { parishId: string; sources: SourceRow[]; onChange: () => void; forManager?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<SourceKind>('bulletin_pdf');
  const [mode, setMode] = useState<'url' | 'pattern'>('url');
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = url.trim();
    if (!/^https?:\/\/\S+$/.test(v)) return setError('Enter a full link starting with https://');
    if (mode === 'pattern' && !/\{YYYY\}|\{MM\}|\{DD\}|\{M\}|\{D\}/.test(v)) {
      return setError('A dated pattern needs {YYYY}, {MM} and {DD} where the date goes.');
    }
    try {
      must(await supabase.from('parish_source').insert({
        parish_id: parishId, kind, url: mode === 'url' ? v : null, url_pattern: mode === 'pattern' ? v : null,
        label: label.trim() || null, is_primary: sources.length === 0,
      }));
      setAdding(false);
      setUrl('');
      setLabel('');
      setError(null);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const update = async (s: SourceRow, patch: Partial<SourceRow>) => {
    if (patch.is_primary) must(await supabase.from('parish_source').update({ is_primary: false }).eq('parish_id', parishId));
    must(await supabase.from('parish_source').update(patch).eq('id', s.id));
    onChange();
  };

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>{forManager ? 'Bulletin and website links' : 'Where to check'}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {forManager
              ? 'Where people (and our weekly check) find your bulletin and schedule. Bulletins with dated links can use a pattern.'
              : 'The first one is opened in the weekly check. Bulletins with dated links can use a pattern.'}
          </p>
        </div>
        {!adding && <button onClick={() => setAdding(true)}>+ Add a source</button>}
      </div>

      {sources.filter((s) => !forManager || MANAGER_KINDS.includes(s.kind)).map((s) => (
        <div key={s.id} className="service">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 8 }}>
              <strong>{s.label ?? SOURCE_KIND_LABELS[s.kind]}</strong>
              {s.is_primary && <span className="pill accent">Main</span>}
              <span className={`pill ${HEALTH_LABELS[s.health]?.tone ?? 'muted'}`} title={s.health_note ?? undefined}>
                {HEALTH_LABELS[s.health]?.label ?? s.health}
              </span>
              {s.found_by ? <span className="small muted">found by {s.found_by}{s.platform ? ` · ${s.platform}` : ''}</span> : null}
              {s.confirmed ? <span className="pill ok">Works</span> : <span className="pill">Not confirmed</span>}
            </div>
            <div className="small muted" style={{ overflowWrap: 'anywhere' }}>
              {s.url_pattern ? (
                <>Pattern: {s.url_pattern} · this week: <a href={bulletinCandidates(s.url_pattern, today)[0]!.url} target="_blank" rel="noreferrer">open ↗</a></>
              ) : (
                <a href={s.url!} target="_blank" rel="noreferrer">{s.url}</a>
              )}
              {s.last_checked_at ? ` · used ${formatDate(s.last_checked_at)}` : ''}
            </div>
            {s.health_note && s.health !== 'ok' ? <div className="small" style={{ color: 'var(--warn-text)' }}>{s.health_note}</div> : null}
          </div>
          <div className="row" style={{ gap: 4 }}>
            {!s.is_primary && <button className="quiet" onClick={() => void update(s, { is_primary: true })}>Make main</button>}
            <button className="quiet" onClick={() => void update(s, { confirmed: !s.confirmed })}>{s.confirmed ? 'Mark broken' : 'Mark working'}</button>
            <button
              className="danger"
              onClick={async () => {
                if (!window.confirm('Remove this source?')) return;
                must(await supabase.from('parish_source').delete().eq('id', s.id));
                onChange();
              }}
            >
              Remove
            </button>
          </div>
        </div>
      ))}

      {adding && (
        <form className="panel" onSubmit={add}>
          <div className="grid2">
            <label className="field">
              Type
              <select value={kind} onChange={(e) => setKind(e.target.value as SourceKind)}>
                {Object.entries(SOURCE_KIND_LABELS)
                  .filter(([v]) => !forManager || MANAGER_KINDS.includes(v as SourceKind))
                  .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="field">
              Label <span className="hint">Optional</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Weekly bulletin" />
            </label>
          </div>
          <div className="row">
            <label className="check"><input type="radio" checked={mode === 'url'} onChange={() => setMode('url')} /> A fixed link</label>
            <label className="check"><input type="radio" checked={mode === 'pattern'} onChange={() => setMode('pattern')} /> A link that changes each Sunday</label>
          </div>
          <label className="field">
            {mode === 'url' ? 'Link' : 'Pattern'}
            {mode === 'pattern' && <span className="hint">Paste one week’s bulletin link and replace the date with {'{YYYY}'}, {'{MM}'}, {'{DD}'}, e.g. …/bulletins/{'{YYYY}_{MM}_{DD}'}.pdf</span>}
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </label>
          {error && <div className="banner error">{error}</div>}
          <div className="row">
            <button type="submit">Add source</button>
            <button type="button" className="secondary" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
