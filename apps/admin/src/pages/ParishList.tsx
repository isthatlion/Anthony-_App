import { formatDate, isStale } from '@parish/shared/display';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { must, supabase, type OverviewRow } from '../lib/db';
import { RITE_LABELS } from '../lib/labels';

type Show = 'all' | 'no-times' | 'has-times' | 'pin';

type Sort = 'attention' | 'name' | 'city';

export function ParishList() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [diocese, setDiocese] = useState('');
  const [sort, setSort] = useState<Sort>('attention');
  const [show, setShow] = useState<Show>('all');

  useEffect(() => {
    supabase
      .from('admin_parish_overview')
      .select('*')
      .then((r) => {
        try {
          setRows(must(r) as OverviewRow[]);
        } catch (e) {
          setError((e as Error).message);
        }
      });
  }, []);

  const dioceses = useMemo(() => [...new Set((rows ?? []).map((r) => r.diocese_name))].sort(), [rows]);
  const [now] = useState(() => new Date());

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (rows ?? []).filter(
      (r) =>
        (!diocese || r.diocese_name === diocese) &&
        (show === 'all' ||
          (show === 'no-times' && r.live_services === 0) ||
          (show === 'has-times' && r.live_services > 0) ||
          (show === 'pin' && !r.location_verified)) &&
        (!needle || `${r.name} ${r.city}`.toLowerCase().includes(needle)),
    );
    return list.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'city') return a.city.localeCompare(b.city) || a.name.localeCompare(b.name);
      return (a.oldest_verified_at ?? '').localeCompare(b.oldest_verified_at ?? '') || a.name.localeCompare(b.name);
    });
  }, [rows, q, diocese, sort, show]);

  const stale = (rows ?? []).filter((r) => isStale(r.oldest_verified_at, now)).length;

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Parishes</h1>
          {rows && (
            <p className="muted" style={{ margin: 0 }}>
              {rows.length} parishes in {dioceses.length} {dioceses.length === 1 ? 'diocese' : 'dioceses'}
              {stale ? ` · ${stale} need re-checking` : ''}
            </p>
          )}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Link className="button secondary" to="/import">Import parishes</Link>
          <Link className="button" to="/parish/new">+ Add parish</Link>
        </div>
      </div>

      <div className="card">
        <div className="row">
          <input placeholder="Search by name or city" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 220 }} aria-label="Search parishes" />
          <select value={diocese} onChange={(e) => setDiocese(e.target.value)} style={{ flex: 1, minWidth: 180 }} aria-label="Diocese">
            <option value="">All dioceses</option>
            {dioceses.map((d) => <option key={d}>{d}</option>)}
          </select>
          <select value={show} onChange={(e) => setShow(e.target.value as Show)} style={{ flex: 1, minWidth: 180 }} aria-label="Show">
            <option value="all">All parishes</option>
            <option value="no-times">No times entered yet</option>
            <option value="has-times">Times entered</option>
            <option value="pin">Map pin not checked</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ flex: 1, minWidth: 180 }} aria-label="Sort">
            <option value="attention">Needs checking first</option>
            <option value="name">Name</option>
            <option value="city">City</option>
          </select>
        </div>

        {error && <div className="banner error">{error}</div>}
        {!rows && !error && <p className="muted">Loading…</p>}
        {rows && (
          <table>
            <thead>
              <tr><th>Parish</th><th>City</th><th>Times</th><th>Last checked</th><th></th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => navigate(`/parish/${r.id}`)}>
                  <td>
                    <Link to={`/parish/${r.id}`} onClick={(e) => e.stopPropagation()}><strong>{r.name}</strong></Link>
                    <div className="small muted">
                      {r.diocese_name}
                      {r.kind !== 'parish' ? ` · ${r.kind}` : ''}
                      {r.rite !== 'ROMAN' ? ` · ${RITE_LABELS[r.rite]}` : ''}
                    </div>
                  </td>
                  <td>{r.city}, {r.province}</td>
                  <td>
                    {r.live_services === 0 ? (
                      <span className="pill warn">No times yet</span>
                    ) : (
                      <>
                        {r.live_services}
                        {r.confession_services === 0 && <div><span className="pill">No confession times</span></div>}
                      </>
                    )}
                  </td>
                  <td>
                    {r.oldest_verified_at ? (
                      <span className={isStale(r.oldest_verified_at, now) ? 'pill warn' : 'pill ok'}>{formatDate(r.oldest_verified_at)}</span>
                    ) : (
                      <span className="pill warn">Never</span>
                    )}
                  </td>
                  <td>
                    {r.open_reports > 0 && <span className="pill warn">{r.open_reports} report{r.open_reports > 1 ? 's' : ''}</span>}
                    {!r.is_active && <span className="pill">Hidden</span>}
                    {!r.location_verified && <span className="pill" title="Map pin not checked yet">Pin?</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
