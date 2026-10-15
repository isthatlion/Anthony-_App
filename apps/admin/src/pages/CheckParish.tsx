import { deviceLocalDate, formatDate, formatTime, SERVICE_LABELS } from '@parish/shared/display';
import { bulletinCandidates } from '@parish/shared/sources';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SchedulePreview } from '../components/SchedulePreview';
import {
  PARISH_COLUMNS,
  must,
  nowIso,
  supabase,
  type ExceptionRow,
  type ParishRow,
  type ReportRow,
  type SeasonRow,
  type ServiceRow,
  type SourceRow,
  type SourceType,
} from '../lib/db';
import { REPORT_KIND_LABELS, SOURCE_KIND_LABELS, SOURCE_LABELS } from '../lib/labels';
import { nextInQueue } from '../lib/queue';

interface Data {
  parish: ParishRow & { directory_masstimes: string | null };
  services: ServiceRow[];
  exceptions: ExceptionRow[];
  seasons: SeasonRow[];
  sources: SourceRow[];
  reports: ReportRow[];
  history: { verified_at: string; outcome: string; source_type: SourceType; source_date: string | null; notes: string | null }[];
}

async function fetchData(id: string): Promise<Data> {
  const [p, s, e, se, so, r, h] = await Promise.all([
    supabase.from('parish').select(`${PARISH_COLUMNS}, directory_masstimes`).eq('id', id).single(),
    supabase.from('service').select('*').eq('parish_id', id),
    supabase.from('schedule_exception').select('*').eq('parish_id', id),
    supabase.from('schedule_season').select('*').eq('parish_id', id),
    supabase.from('parish_source').select('*').eq('parish_id', id).order('is_primary', { ascending: false }).order('kind').order('created_at'),
    supabase.from('correction_report').select('*').eq('parish_id', id).eq('status', 'new').order('created_at'),
    supabase.from('verification').select('verified_at, outcome, source_type, source_date, notes').eq('parish_id', id).order('verified_at', { ascending: false }).limit(5),
  ]);
  return {
    parish: must(p) as unknown as Data['parish'],
    services: must(s) as ServiceRow[],
    exceptions: must(e) as ExceptionRow[],
    seasons: must(se) as SeasonRow[],
    sources: must(so) as SourceRow[],
    reports: must(r) as ReportRow[],
    history: must(h) as Data['history'],
  };
}

/** One parish, one check: open the source, compare, record the result, move on. */
export function CheckParish() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<Data | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const today = deviceLocalDate(now);

  // The record form
  const [sourceId, setSourceId] = useState<string>('');
  const [sourceType, setSourceType] = useState<SourceType>('bulletin');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceDate, setSourceDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // The record form's defaults are chosen once per parish, not on every refresh after saving.
  const initFor = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchData(id!)
      .then((d) => {
        if (!live) return;
        setData(d);
        if (initFor.current === id) return;
        initFor.current = id!;
        const primary = d.sources[0];
        if (primary) {
          setSourceId(primary.id);
          setSourceType(primary.kind.startsWith('bulletin') ? 'bulletin' : primary.kind === 'diocesan_directory' ? 'diocesan_directory' : 'website');
          if (primary.url) setSourceUrl(primary.url);
        }
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id, tick]);

  const next = nextInQueue(id!);
  const hasTimes = (data?.services ?? []).some((s) => s.status === 'live');
  const upcomingChanges = useMemo(() => (data?.exceptions ?? []).filter((e) => e.end_date >= today), [data, today]);

  const pick = (src: SourceRow, url: string, sunday?: string) => {
    setSourceId(src.id);
    setSourceType(src.kind.startsWith('bulletin') ? 'bulletin' : src.kind === 'diocesan_directory' ? 'diocesan_directory' : 'website');
    setSourceUrl(url);
    setSourceDate(sunday ?? '');
  };

  const record = async (outcome: 'unchanged' | 'updated' | 'unreachable') => {
    setSaving(true);
    setError(null);
    try {
      must(
        await supabase.rpc('record_check', {
          p_parish_id: id,
          p_outcome: outcome,
          p_source_type: sourceType,
          p_source_url: sourceUrl || null,
          p_source_date: sourceDate || null,
          p_notes: notes || null,
          p_source_id: sourceId || null,
        }),
      );
      setDone(
        outcome === 'unreachable'
          ? 'Noted that the source couldn’t be opened. The parish stays on the list.'
          : `Recorded. ${data?.parish.name} is verified as of today${sourceDate ? ` from the ${formatDate(sourceDate)} ${sourceType === 'bulletin' ? 'bulletin' : 'source'}` : ''}.`,
      );
      setNotes('');
      setTick((t) => t + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const resolveReport = async (r: ReportRow, status: ReportRow['status']) => {
    const note = { accepted: 'Fixed', rejected: 'Checked: no problem found', duplicate: 'Duplicate report', new: null }[status];
    must(await supabase.from('correction_report').update({ status, moderator_note: note, reviewed_at: nowIso() }).eq('id', r.id));
    setTick((t) => t + 1);
  };

  if (!data) return error ? <div className="banner error">{error}</div> : <p className="muted">Loading…</p>;
  const p = data.parish;

  return (
    <>
      <div className="card-head">
        <div>
          <Link to="/checks" className="small">← Checks</Link>
          <h1>{p.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {p.address_line}, {p.city}
            {p.phone ? ` · ${p.phone}` : ''}
            {' · '}
            {p.last_verified_at ? `Last checked ${formatDate(p.last_verified_at)}` : 'Never checked'}
          </p>
        </div>
        <div className="row">
          <Link className="button secondary" to={`/parish/${p.id}`}>Edit times and details</Link>
          {next && <button onClick={() => { setDone(null); navigate(`/check/${next}`); }}>Next parish →</button>}
        </div>
      </div>

      {data.reports.length > 0 && (
        <section className="card" style={{ borderColor: 'var(--gold)' }}>
          <h2>User reports</h2>
          {data.reports.map((r) => (
            <div key={r.id} className="service">
              <div style={{ flex: 1 }}>
                <span className="pill accent">{REPORT_KIND_LABELS[r.kind]}</span> <span className="small muted">{formatDate(r.created_at)}</span>
                <div style={{ marginTop: 6 }}>“{r.message}”</div>
                {r.contact_email && <div className="small muted">Contact: {r.contact_email}</div>}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button className="secondary" onClick={() => void resolveReport(r, 'accepted')}>Fixed</button>
                <button className="secondary" onClick={() => void resolveReport(r, 'rejected')}>Not a problem</button>
                <button className="quiet" onClick={() => void resolveReport(r, 'duplicate')}>Duplicate</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="grid2" style={{ alignItems: 'start' }}>
        <section className="card">
          <h2>1. Open the source</h2>
          {data.sources.length === 0 && <p className="muted">No sources yet. Add the bulletin or schedule page on the parish page.</p>}
          {data.sources.map((s) => (
            <div key={s.id} className="stack" style={{ gap: 4 }}>
              <div className="row" style={{ gap: 8 }}>
                <strong>{s.label ?? SOURCE_KIND_LABELS[s.kind]}</strong>
                {s.confirmed ? <span className="pill ok">Works</span> : <span className="pill">Not confirmed</span>}
                {s.last_checked_at && <span className="small muted">used {formatDate(s.last_checked_at)}</span>}
              </div>
              {s.url_pattern ? (
                <div className="row" style={{ gap: 6 }}>
                  {bulletinCandidates(s.url_pattern, today).map((c) => (
                    <a key={c.sunday} className="button secondary" href={c.url} target="_blank" rel="noreferrer" onClick={() => pick(s, c.url, c.sunday)}>
                      {c.label} ({formatDate(c.sunday).replace(/, \d{4}$/, '')}) ↗
                    </a>
                  ))}
                </div>
              ) : s.url ? (
                <a className="button secondary" href={s.url} target="_blank" rel="noreferrer" onClick={() => pick(s, s.url!)} style={{ width: 'fit-content' }}>
                  Open {s.kind === 'diocesan_directory' ? 'directory entry' : 'page'} ↗
                </a>
              ) : null}
            </div>
          ))}
          {p.directory_masstimes && (
            <details>
              <summary className="small" style={{ cursor: 'pointer' }}>Archdiocesan directory’s listed times (reference only, may be out of date)</summary>
              <pre className="small" style={{ whiteSpace: 'pre-wrap', background: 'var(--surface-alt)', padding: 12, borderRadius: 8 }}>{p.directory_masstimes}</pre>
            </details>
          )}
        </section>

        <section className="card">
          <h2>2. Compare with what we show</h2>
          {hasTimes ? (
            <SchedulePreview services={data.services} exceptions={data.exceptions} seasons={data.seasons} timezone={p.timezone} />
          ) : (
            <div className="banner warn">No times entered yet. Use “Edit times and details” to add them from the bulletin, then come back and record the check.</div>
          )}
          {upcomingChanges.length > 0 && (
            <div className="stack">
              <strong>Upcoming changes</strong>
              {upcomingChanges.map((e) => (
                <div key={e.id} className="small">
                  {formatDate(e.start_date)}: {e.kind === 'ADDED' ? `extra ${SERVICE_LABELS[e.service_type ?? 'OTHER'].toLowerCase()} at ${formatTime(e.start_local!)}` : e.kind === 'REPLACED' ? `moved to ${formatTime(e.start_local!)}` : 'cancelled'}
                  {e.reason ? ` (${e.reason})` : ''}
                </div>
              ))}
            </div>
          )}
          <p className="small muted" style={{ margin: 0 }}>
            Look for holidays, Holy Week, summer hours, “no confessions this Saturday”. Add them as schedule changes.
          </p>
        </section>
      </div>

      <section className="card">
        <h2>3. Record the check</h2>
        <div className="grid2">
          <label className="field">
            Checked against
            <select value={sourceType} onChange={(e) => setSourceType(e.target.value as SourceType)}>
              {Object.entries(SOURCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="field">
            Date on the source <span className="hint">The bulletin’s Sunday. Filled in when you open one above.</span>
            <input type="date" value={sourceDate} onChange={(e) => setSourceDate(e.target.value)} />
          </label>
        </div>
        <label className="field">
          Link <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" />
        </label>
        <label className="field">
          Note <span className="hint">Optional, e.g. “Confession moved to 3:30 from next week”</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        {error && <div className="banner error" role="alert">{error}</div>}
        {done && <div className="banner ok" role="status">{done}</div>}
        <div className="row">
          <button disabled={saving || !hasTimes} onClick={() => void record('unchanged')} title={hasTimes ? '' : 'Enter the times first'}>
            ✓ Nothing changed
          </button>
          <button className="secondary" disabled={saving || !hasTimes} onClick={() => void record('updated')}>
            I updated the times
          </button>
          <button className="danger" disabled={saving} onClick={() => void record('unreachable')}>
            Couldn’t open the source
          </button>
          {next && done && <button onClick={() => { setDone(null); navigate(`/check/${next}`); }}>Next parish →</button>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          “Nothing changed” and “I updated the times” mark every time at this parish as verified today from this source.
        </p>
      </section>

      {data.history.length > 0 && (
        <section className="card">
          <h3>Recent checks</h3>
          {data.history.map((h, i) => (
            <div key={i} className="small">
              {formatDate(h.verified_at)}: {h.outcome === 'unchanged' ? 'nothing changed' : h.outcome === 'updated' ? 'times updated' : 'source unreachable'}
              {' · '}{SOURCE_LABELS[h.source_type]}{h.source_date ? ` (${formatDate(h.source_date)})` : ''}
              {h.notes ? ` · ${h.notes}` : ''}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
