import { formatDate } from '@parish/shared/display';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { must, supabase, type QueueRow, type ReportRow } from '../lib/db';
import { REPORT_KIND_LABELS, RITE_LABELS } from '../lib/labels';
import { saveQueue } from '../lib/queue';

type Tab = 'due' | 'missing' | 'reports' | 'done';

const TABS: { value: Tab; label: string; help: string }[] = [
  { value: 'due', label: 'Due now', help: 'User reports first, then parishes that are unverified or haven’t been checked this week. Oldest first.' },
  { value: 'missing', label: 'To confirm or enter', help: 'Parishes with times from the diocesan directory that nobody has checked yet, or with no times at all. Open the bulletin, fix or add times, then record the check.' },
  { value: 'reports', label: 'User reports', help: 'Problems reported from the app. Each one also puts its parish at the top of “Due now”.' },
  { value: 'done', label: 'Up to date', help: 'Checked within the last week.' },
];

/** The weekly routine: what to check next, in order. */
export function Checks() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'due';
  const [queue, setQueue] = useState<QueueRow[] | null>(null);
  const [reports, setReports] = useState<(ReportRow & { parish: { name: string; city: string } | null })[]>([]);
  const [zone, setZone] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([
      supabase.from('check_queue').select('*').order('priority').order('last_verified_at', { nullsFirst: true }).order('name'),
      supabase.from('correction_report').select('*, parish(name, city)').eq('status', 'new').order('created_at'),
    ])
      .then(([q, r]) => {
        if (!live) return;
        setQueue(must(q) as QueueRow[]);
        setReports(must(r) as (ReportRow & { parish: { name: string; city: string } | null })[]);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  const zones = useMemo(() => [...new Set((queue ?? []).map((r) => r.zone).filter(Boolean) as string[])].sort(), [queue]);
  const rows = useMemo(() => {
    const list = (queue ?? []).filter((r) => !zone || r.zone === zone);
    if (tab === 'due') return list.filter((r) => r.priority <= 3);
    if (tab === 'missing') return list.filter((r) => r.priority === 4);
    if (tab === 'done') return list.filter((r) => r.priority === 9);
    return [];
  }, [queue, tab, zone]);

  const count = (t: Tab) =>
    t === 'reports'
      ? reports.length
      : (queue ?? []).filter((r) => (t === 'due' ? r.priority <= 3 : t === 'missing' ? r.priority === 4 : r.priority === 9)).length;

  const open = (id: string) => {
    saveQueue(rows.map((r) => r.id));
    navigate(`/check/${id}`);
  };

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Checks</h1>
          <p className="muted" style={{ margin: 0 }}>Work down the list. Each check takes a minute or two with the bulletin open.</p>
        </div>
        {rows.length > 0 && tab !== 'reports' && (
          <button onClick={() => open(rows[0]!.id)}>Start with the first →</button>
        )}
      </div>

      <div className="row" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            className={tab === t.value ? '' : 'secondary'}
            onClick={() => setParams({ tab: t.value })}
          >
            {t.label} <span className="pill" style={{ marginLeft: 4 }}>{queue ? count(t.value) : '…'}</span>
          </button>
        ))}
      </div>
      <p className="muted small" style={{ margin: 0 }}>{TABS.find((t) => t.value === tab)!.help}</p>

      {error && <div className="banner error">{error}</div>}

      {tab === 'reports' ? (
        <div className="card">
          {reports.length === 0 && <p className="muted">No open reports.</p>}
          {reports.map((r) => (
            <div key={r.id} className="service">
              <div style={{ flex: 1 }}>
                <div><strong>{r.parish?.name}</strong> <span className="muted small">{r.parish?.city}</span></div>
                <div className="small"><span className="pill accent">{REPORT_KIND_LABELS[r.kind]}</span> {formatDate(r.created_at)}</div>
                <div style={{ marginTop: 6 }}>“{r.message}”</div>
              </div>
              <Link className="button" to={`/check/${r.parish_id}`}>Check this parish</Link>
            </div>
          ))}
        </div>
      ) : (
        <div className="card">
          <div className="row">
            <select value={zone} onChange={(e) => setZone(e.target.value)} style={{ maxWidth: 260 }} aria-label="Zone">
              <option value="">All areas</option>
              {zones.map((z) => <option key={z}>{z}</option>)}
            </select>
            <span className="muted small">{rows.length} parishes</span>
          </div>
          {!queue && !error && <p className="muted">Loading…</p>}
          <table>
            <thead><tr><th>Parish</th><th>Area</th><th>Why</th><th>Last checked</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => open(r.id)}>
                  <td>
                    <a href={`/check/${r.id}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); open(r.id); }}><strong>{r.name}</strong></a>
                    <div className="small muted">
                      {r.diocese_name}
                      {r.rite !== 'ROMAN' ? ` · ${RITE_LABELS[r.rite]}` : ''}
                      {r.kind !== 'parish' ? ` · ${r.kind}` : ''}
                    </div>
                  </td>
                  <td>{r.zone ?? r.city}</td>
                  <td><span className={r.priority === 1 ? 'pill warn' : r.priority === 9 ? 'pill ok' : 'pill accent'}>{r.reason}</span></td>
                  <td>{r.last_verified_at ? formatDate(r.last_verified_at) : <span className="muted">Never</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
