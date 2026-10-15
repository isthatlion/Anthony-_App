import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { must, supabase, type CoverageRow, type OverviewRow } from '../lib/db';

function Bar({ value, total, tone = 'accent' }: { value: number; total: number; tone?: 'accent' | 'ok' | 'warn' }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  const color = tone === 'ok' ? 'var(--ok-text)' : tone === 'warn' ? 'var(--warn-text)' : 'var(--accent)';
  return (
    <div className="stack" style={{ gap: 2 }} aria-label={`${value} of ${total} (${pct}%)`}>
      <div className="small"><strong>{value}</strong> <span className="muted">/ {total} · {pct}%</span></div>
      <div style={{ height: 8, background: 'var(--surface-alt)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color }} />
      </div>
    </div>
  );
}

/** How complete and how fresh the data is: the measure of "you don't have to double-check". */
export function Coverage() {
  const [rows, setRows] = useState<CoverageRow[] | null>(null);
  const [parishes, setParishes] = useState<OverviewRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([supabase.from('coverage_report').select('*'), supabase.from('admin_parish_overview').select('*').eq('is_active', true)])
      .then(([c, p]) => {
        if (!live) return;
        setRows((must(c) as CoverageRow[]).sort((a, b) => b.parishes - a.parishes));
        setParishes(must(p) as OverviewRow[]);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  const total = useMemo(() => {
    const t = { parishes: 0, with_times: 0, verified_7d: 0, verified_30d: 0, unverified: 0, with_confirmed_source: 0, pin_unchecked: 0 };
    for (const r of rows ?? []) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k];
    return t;
  }, [rows]);

  const byZone = useMemo(() => {
    const m = new Map<string, { zone: string; parishes: number; withTimes: number; fresh: number }>();
    for (const p of parishes) {
      const zone = p.zone ?? p.diocese_name;
      const z = m.get(zone) ?? { zone, parishes: 0, withTimes: 0, fresh: 0 };
      z.parishes++;
      if (p.live_services > 0) z.withTimes++;
      if (p.verification_state === 'fresh' || p.verification_state === 'ok') z.fresh++;
      m.set(zone, z);
    }
    return [...m.values()].sort((a, b) => a.withTimes / a.parishes - b.withTimes / b.parishes || a.zone.localeCompare(b.zone));
  }, [parishes]);

  if (error) return <div className="banner error">{error}</div>;
  if (!rows) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>Coverage</h1>
      <p className="muted" style={{ margin: 0 }}>Goal: every parish in the pilot area has times, checked within the last 4 weeks.</p>

      <div className="grid2">
        <div className="card"><h3>Times entered</h3><Bar value={total.with_times} total={total.parishes} /></div>
        <div className="card"><h3>Checked in the last 7 days</h3><Bar value={total.verified_7d} total={total.parishes} tone="ok" /></div>
        <div className="card"><h3>Checked in the last 30 days</h3><Bar value={total.verified_30d} total={total.parishes} tone="ok" /></div>
        <div className="card"><h3>Source confirmed working</h3><Bar value={total.with_confirmed_source} total={total.parishes} /></div>
      </div>

      <div className="card">
        <h2>By diocese</h2>
        <table>
          <thead><tr><th>Diocese / eparchy</th><th>Parishes</th><th>With times</th><th>Checked ≤ 7 days</th><th>Unverified</th><th>Pins to check</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.diocese_id}>
                <td><strong>{r.diocese_name}</strong></td>
                <td>{r.parishes}</td>
                <td style={{ minWidth: 140 }}><Bar value={r.with_times} total={r.parishes} /></td>
                <td style={{ minWidth: 140 }}><Bar value={r.verified_7d} total={r.parishes} tone="ok" /></td>
                <td>{r.unverified}</td>
                <td>{r.pin_unchecked ? <Link to="/">{r.pin_unchecked}</Link> : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>By area</h2>
        <p className="muted small" style={{ margin: 0 }}>Least complete first. Useful for sharing the work out by area.</p>
        <table>
          <thead><tr><th>Area</th><th>Parishes</th><th>With times</th><th>Checked ≤ 4 weeks</th></tr></thead>
          <tbody>
            {byZone.map((z) => (
              <tr key={z.zone}>
                <td>{z.zone}</td>
                <td>{z.parishes}</td>
                <td style={{ minWidth: 160 }}><Bar value={z.withTimes} total={z.parishes} /></td>
                <td style={{ minWidth: 160 }}><Bar value={z.fresh} total={z.parishes} tone="ok" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
