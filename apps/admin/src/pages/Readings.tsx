import { formatDate } from '@parish/shared/display';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { type ReadingRow } from '../lib/bulletin';
import { supabase } from '../lib/db';

const TABS = [
  { key: 'open', label: 'To check' },
  { key: 'auto_published', label: 'Published automatically' },
  { key: 'reviewed', label: 'Checked' },
] as const;

// Bulletin dates are calendar days ("2026-10-18"): format them as such, not as UTC midnight.
const when = (day: string | null) => (day ? formatDate(day).replace(/, \d{4}$/, '') : '—');
const pretty = (k: string) => k.toLowerCase().replace(/^(\w+) (\w\w) /, (_, t: string, d: string) => `${t} ${d[0]!.toUpperCase()}${d[1]} `);

/** Fired after a decision so the menu's count of bulletins to check updates. */
export const READINGS_CHANGED = 'anthony:readings-changed';

/** Bulletins whose times differ from ours: the list, each opening the verification page. */
export function Readings() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') ?? 'open') as (typeof TABS)[number]['key'];
  const [rows, setRows] = useState<ReadingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(null);
    const q = supabase
      .from('bulletin_reading')
      .select('id, parish_id, source, url, bulletin_date, read_at, outcome, read_from, keys, added, removed, review, auto_reason, review_note, reviewed_at, parish(name, city, timezone)')
      .order(tab === 'open' ? 'read_at' : 'reviewed_at', { ascending: tab === 'open', nullsFirst: false })
      .limit(tab === 'open' ? 500 : 100);
    void (tab === 'reviewed' ? q.in('review', ['approved', 'dismissed']) : q.eq('review', tab)).then((r) => {
      if (r.error) setError(r.error.message);
      else setRows(r.data as unknown as ReadingRow[]);
    });
    window.dispatchEvent(new Event(READINGS_CHANGED));
  }, [tab]);

  if (error) return <div className="banner error">{error}</div>;
  const changed = rows?.filter((r) => r.removed.length) ?? [];
  const added = rows?.filter((r) => !r.removed.length) ?? [];

  const list = (items: ReadingRow[]) => (
    <div className="stack" style={{ gap: 0 }}>
      {items.map((r) => (
        <Link key={r.id} to={`/readings/${r.id}`} className="service reading-row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{r.parish?.name}</strong> <span className="muted small">· {r.parish?.city}</span>
            <div className="small muted">
              {r.removed.length ? <span>On file, not in the bulletin: {r.removed.map(pretty).join(', ')}. </span> : null}
              {r.added.length ? <span>In the bulletin, not on file: {r.added.slice(0, 6).map(pretty).join(', ')}{r.added.length > 6 ? ` and ${r.added.length - 6} more` : ''}.</span> : null}
            </div>
            {tab !== 'open' && r.review_note && <div className="small">Note: {r.review_note}</div>}
          </div>
          <div className="stack" style={{ justifyItems: 'end', gap: 4 }}>
            <span className="small muted">{r.source === 'website' ? `Web page, read ${when(r.bulletin_date)}` : `Bulletin ${when(r.bulletin_date)}`}</span>
            {r.read_from === 'intentions' && <span className="pill">From Mass intentions</span>}
            {tab === 'reviewed' && <span className={`pill ${r.review === 'approved' ? 'ok' : ''}`}>{r.review === 'approved' ? 'Published' : 'Kept our times'}</span>}
          </div>
          <span aria-hidden>›</span>
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Bulletin checks</h1>
          <p className="muted" style={{ margin: 0 }}>
            Bulletins (and, for parishes without a readable bulletin, their web pages) whose times differ from ours. Open one to compare it with the page and publish the right times.
          </p>
        </div>
      </div>
      <div className="days" role="tablist">
        {TABS.map((t) => (
          <label key={t.key} className={tab === t.key ? 'on' : ''}>
            <input type="radio" checked={tab === t.key} onChange={() => setParams(t.key === 'open' ? {} : { tab: t.key })} />
            {t.label}
          </label>
        ))}
      </div>
      {rows === null ? <p className="muted">Loading…</p> : rows.length === 0 ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>{tab === 'open' ? 'Nothing to check. Every bulletin read agrees with our times.' : 'None yet.'}</p></div>
      ) : tab === 'open' ? (
        <>
          {changed.length > 0 && (
            <section className="card">
              <h2>A time on file may have changed ({changed.length})</h2>
              <p className="small muted" style={{ margin: 0 }}>The bulletin doesn’t show a time we have. Check these first.</p>
              {list(changed)}
            </section>
          )}
          {added.length > 0 && (
            <section className="card">
              <h2>New information ({added.length})</h2>
              <p className="small muted" style={{ margin: 0 }}>The bulletin lists times we don’t have (often confession, adoration or rosary).</p>
              {list(added)}
            </section>
          )}
        </>
      ) : (
        <section className="card">{list(rows)}</section>
      )}
    </>
  );
}
