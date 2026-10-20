import { formatDate } from '@parish/shared/display';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { must, supabase, type PipelineRun, type SourceHealth } from '../lib/db';
import { HEALTH_LABELS, SOURCE_KIND_LABELS } from '../lib/labels';

interface AttentionSource {
  id: string;
  kind: keyof typeof SOURCE_KIND_LABELS;
  url: string | null;
  url_pattern: string | null;
  health: SourceHealth;
  health_note: string | null;
  parish: { id: string; name: string; city: string } | null;
}

interface Rediscover {
  parish_id: string;
  rediscovery_reason: string | null;
  last_bulletin_date: string | null;
  parish: { name: string; city: string } | null;
}

/** The weekly source run: its report, links that need attention, and parishes needing a new source. */
export function Sources() {
  const [run, setRun] = useState<PipelineRun | null>(null);
  const [links, setLinks] = useState<AttentionSource[]>([]);
  const [rediscover, setRediscover] = useState<Rediscover[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from('pipeline_run').select('*').order('id', { ascending: false }).limit(1),
      supabase
        .from('parish_source')
        .select('id, kind, url, url_pattern, health, health_note, parish:parish_id ( id, name, city )')
        .in('health', ['broken', 'moved', 'not_parish', 'stale'])
        .order('health'),
      supabase
        .from('source_profile')
        .select('parish_id, rediscovery_reason, last_bulletin_date, parish:parish_id ( name, city )')
        .eq('needs_rediscovery', true),
    ])
      .then(([r, l, d]) => {
        setRun((must(r) as PipelineRun[])[0] ?? null);
        setLinks(must(l) as unknown as AttentionSource[]);
        setRediscover((must(d) as unknown as Rediscover[]).sort((a, b) => (a.parish?.name ?? '').localeCompare(b.parish?.name ?? '')));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="stack">
      <h1>Sources</h1>
      <p className="muted">
        Each week Anthony checks every parish's links and looks for its newest bulletin. Run it by hand with{' '}
        <code>npm run pipeline</code>.
      </p>
      {error ? <div className="banner error">{error}</div> : null}

      <section className="card">
        <div className="card-head">
          <h2>Latest run</h2>
          {run ? (
            <span className={`pill ${run.status === 'done' ? 'ok' : run.status === 'failed' ? 'bad' : 'warn'}`}>
              {run.status === 'running' ? 'Running…' : run.status === 'done' ? `Finished ${formatDate(run.finished_at!)}` : 'Failed'}
            </span>
          ) : null}
        </div>
        {run?.report ? <pre className="report">{run.report}</pre> : <p className="muted">No run yet.</p>}
      </section>

      <section className="card">
        <h2>Links needing attention ({links.length})</h2>
        {links.length === 0 ? <p className="muted">All links passed the latest check.</p> : null}
        {links.map((s) => (
          <div key={s.id} className="service">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <strong>{s.parish ? <Link to={`/parish/${s.parish.id}`}>{s.parish.name}</Link> : 'Unknown parish'}</strong>
                <span className="small muted">{SOURCE_KIND_LABELS[s.kind]}</span>
                <span className={`pill ${HEALTH_LABELS[s.health]?.tone ?? 'muted'}`}>{HEALTH_LABELS[s.health]?.label ?? s.health}</span>
              </div>
              <div className="small muted" style={{ overflowWrap: 'anywhere' }}>{s.url ?? s.url_pattern}</div>
              {s.health_note ? <div className="small">{s.health_note}</div> : null}
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Parishes needing a new bulletin source ({rediscover.length})</h2>
        <p className="muted small">No bulletin found at their known addresses for 2+ weeks, or none known yet. Finding new ones is phase 3.</p>
        {rediscover.map((r) => (
          <div key={r.parish_id} className="service">
            <div style={{ flex: 1 }}>
              <strong><Link to={`/parish/${r.parish_id}`}>{r.parish?.name ?? r.parish_id}</Link></strong>
              <span className="small muted"> · {r.parish?.city}</span>
              <div className="small muted">
                {r.rediscovery_reason}
                {r.last_bulletin_date ? ` Last bulletin: ${formatDate(r.last_bulletin_date)}.` : ''}
              </div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
