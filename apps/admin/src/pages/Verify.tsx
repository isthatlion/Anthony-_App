import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { parseKey } from '@parish/shared/bulletin-changes';
import { formatDate, formatTime } from '@parish/shared/display';
import { DAY_NAMES, keyOrder, loadPictures, publishReading, serviceKeys, type PagePicture, type ReadingRow } from '../lib/bulletin';
import { must, supabase, type ServiceRow } from '../lib/db';
import { READINGS_CHANGED } from './Readings';

const TYPE_NAMES: Record<string, string> = { MASS: 'Mass', CONFESSION: 'Confession', ADORATION: 'Adoration', ROSARY: 'Rosary', OTHER: 'Other' };
const TYPE_ORDER = ['MASS', 'CONFESSION', 'ADORATION', 'ROSARY', 'OTHER'];

type Status = 'match' | 'new' | 'missing';
interface Row {
  key: string;
  status: Status;
  /** False for times tied to a Mass ("after the 8:00 Mass"): those are edited on the parish page. */
  applicable: boolean;
  lines: { page: number; line: number; text: string }[];
}

const loose = (k: string) => k.replace(/ (after|before) \d\d:\d\d$/, ' $1 *');

function describe(key: string): string {
  const [, day, ...rest] = key.split(' ');
  const time = rest.join(' ');
  const t = /^\d\d:\d\d$/.test(time) ? formatTime(time) : time.replace(/^(after|before) (\d\d:\d\d)$/, (_, r: string, x: string) => `${r} the ${formatTime(x)} Mass`).replace(/ \*$/, ' Mass');
  return `${DAY_NAMES[day!] ?? day} ${t}`;
}

/**
 * The verification page: on the left, each time the reader found next to the times on file,
 * ready to publish; on the right, the bulletin page it came from, with the lines highlighted.
 */
export function Verify() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [reading, setReading] = useState<ReadingRow | null>(null);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [pictures, setPictures] = useState<PagePicture[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [wholePage, setWholePage] = useState(false);
  const viewer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setReading(null);
    setPictures(null);
    setDone(null);
    setError(null);
    setSelected(null);
    void (async () => {
      try {
        const r = must(await supabase.from('bulletin_reading').select('*, parish(name, city, timezone)').eq('id', Number(id)).single()) as unknown as ReadingRow;
        const s = must(await supabase.from('service').select('*').eq('parish_id', r.parish_id).eq('status', 'live').is('season_id', null)) as ServiceRow[];
        if (!live) return;
        setReading(r);
        setServices(s);
        const pics = await loadPictures(r.id);
        if (live) setPictures(pics);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  // Compare with the times on file now (they may have changed since the bulletin was read).
  const rows = useMemo<Row[]>(() => {
    if (!reading) return [];
    const items = reading.details?.items ?? [];
    const onFile = new Set(services.flatMap(serviceKeys));
    const types = new Set(reading.keys.map((k) => k.split(' ')[0]!));
    const linesOf = (key: string) => items.filter((it) => it.keys.includes(key)).map((it) => ({ page: it.page, line: it.line, text: it.text }));
    const out: Row[] = [];
    for (const k of reading.keys) {
      const match = onFile.has(k) || [...onFile].some((f) => loose(f) === k);
      out.push({ key: k, status: match ? 'match' : 'new', applicable: !!parseKey(k), lines: linesOf(k) });
    }
    for (const k of onFile) {
      if (!types.has(k.split(' ')[0]!) || reading.keys.includes(k) || reading.keys.includes(loose(k))) continue;
      out.push({ key: k, status: 'missing', applicable: true, lines: [] });
    }
    return out.sort((a, b) => keyOrder(a.key).localeCompare(keyOrder(b.key)));
  }, [reading, services]);

  // Proposed: add what's new; remove what's missing when the bulletin has another time that day.
  useEffect(() => {
    const next = new Set<string>();
    for (const r of rows) {
      if (!r.applicable) continue;
      if (r.status === 'new') next.add(r.key);
      if (r.status === 'missing') {
        const [type, day] = r.key.split(' ');
        if (rows.some((x) => x.status === 'new' && x.key.startsWith(`${type} ${day} `))) next.add(r.key);
      }
    }
    setChecked(next);
  }, [rows]);

  const highlight = useMemo(() => {
    const all = new Set((reading?.details?.items ?? []).map((it) => `${it.page}:${it.line}`));
    const strong = new Set(rows.find((r) => r.key === selected)?.lines.map((l) => `${l.page}:${l.line}`) ?? []);
    return { all, strong };
  }, [reading, rows, selected]);

  // Bring the selected line into view in the bulletin (or web page).
  useEffect(() => {
    const box = viewer.current;
    const el = box?.querySelector<HTMLElement>('.strong');
    if (!el || !box) return;
    box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 120, behavior: 'smooth' });
  }, [highlight]);

  const toggle = (key: string) => setChecked((c) => { const n = new Set(c); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  const goNext = async (message: string) => {
    window.dispatchEvent(new Event(READINGS_CHANGED));
    const { data } = await supabase.from('bulletin_reading').select('id').eq('review', 'open').order('read_at').limit(1);
    const next = (data as { id: number }[] | null)?.[0]?.id;
    setDone(message);
    setBusy(false);
    if (next) navigate(`/readings/${next}`, { state: { message } });
  };

  const publish = async () => {
    if (!reading) return;
    setBusy(true);
    setError(null);
    try {
      const add = rows.filter((r) => r.status === 'new' && checked.has(r.key)).map((r) => r.key);
      const remove = rows.filter((r) => r.status === 'missing' && checked.has(r.key)).map((r) => r.key);
      const n = await publishReading(reading, add, remove, note || null);
      await goNext(`${reading.parish?.name}: published. The app now shows ${n} upcoming times for this parish.`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const keepOurs = async () => {
    if (!reading) return;
    setBusy(true);
    setError(null);
    try {
      must(await supabase.rpc('admin_review_reading', { p_reading_id: reading.id, p_decision: 'dismissed', p_note: note || null }));
      await goNext(`${reading.parish?.name}: kept our times. The same times won’t be raised again.`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (error && !reading) return <div className="banner error">{error}</div>;
  if (!reading) return <p className="muted">Loading…</p>;
  const open = reading.review === 'open';
  const changes = rows.filter((r) => r.status !== 'match' && r.applicable && checked.has(r.key)).length;
  const types = TYPE_ORDER.filter((t) => rows.some((r) => r.key.startsWith(`${t} `)));
  const incoming = (history.state as { usr?: { message?: string } } | null)?.usr?.message;

  return (
    <div className="verify">
      <div className="verify-left stack">
        <Link to="/readings" className="small">← Bulletin checks</Link>
        {(done ?? incoming) && <div className="banner ok" role="status">{done ?? incoming}</div>}
        <div>
          <h1 style={{ marginBottom: 4 }}>{reading.parish?.name}</h1>
          <div className="small muted">
            {reading.parish?.city} · {reading.source === 'website'
              ? `the parish’s web page, read ${reading.bulletin_date ? formatDate(reading.bulletin_date) : ''}`
              : `bulletin of ${reading.bulletin_date ? formatDate(reading.bulletin_date) : '(date not printed)'}`} ·{' '}
            {reading.url && <a href={reading.url} target="_blank" rel="noreferrer">open the original ↗</a>} ·{' '}
            <Link to={`/parish/${reading.parish_id}`}>parish page</Link>
          </div>
        </div>
        {!open && <div className="banner">{reading.review === 'approved' ? 'Published' : reading.review === 'dismissed' ? 'Kept our times' : reading.review === 'auto_published' ? 'Published automatically' : 'Replaced by a newer bulletin'}{reading.review_note ? `: ${reading.review_note}` : '.'}</div>}
        {open && reading.auto_reason && <p className="small muted" style={{ margin: 0 }}>Not published automatically: {reading.auto_reason}</p>}
        {reading.source === 'website' && (
          <div className="banner warn small">Read from the parish’s web page (its bulletin couldn’t be read). Web pages are sometimes left out of date.</div>
        )}
        {reading.read_from === 'intentions' && (
          <div className="banner warn small">Read from this week’s Mass intentions: one-off Masses (funerals, feasts) can appear, and Masses with no intention can be missing.</div>
        )}

        {types.map((t) => (
          <section key={t} className="card verify-type">
            <h2>{TYPE_NAMES[t]}</h2>
            {rows.filter((r) => r.key.startsWith(`${t} `)).map((r) => (
              <div
                key={r.key}
                className={`verify-row ${r.status}${selected === r.key ? ' selected' : ''}`}
                onMouseEnter={() => r.lines.length && setSelected(r.key)}
                onClick={() => setSelected(r.key)}
              >
                {r.status === 'match' ? (
                  <span className="verify-mark" aria-label="matches">✓</span>
                ) : (
                  <input
                    type="checkbox"
                    aria-label={r.status === 'new' ? `Add ${describe(r.key)}` : `Remove ${describe(r.key)}`}
                    checked={checked.has(r.key)}
                    disabled={!open || !r.applicable}
                    onChange={() => toggle(r.key)}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>
                    <strong>{describe(r.key)}</strong>{' '}
                    <span className={`pill ${r.status === 'match' ? 'ok' : r.status === 'new' ? 'accent' : 'warn'}`}>
                      {r.status === 'match' ? 'matches' : r.status === 'new' ? 'in the bulletin, not on file' : 'on file, not in the bulletin'}
                    </span>
                  </div>
                  {r.lines[0] && <div className="small muted verify-line">“{r.lines[0].text.trim()}”</div>}
                  {!r.applicable && r.status !== 'match' && <div className="small muted">Tied to a Mass: set this on the parish page.</div>}
                </div>
              </div>
            ))}
          </section>
        ))}

        {open && (
          <section className="card verify-actions">
            <label className="field"><span>Note <span className="hint">(optional, kept with the check)</span></span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Called the office to confirm" />
            </label>
            {error && <div className="banner error" role="alert">{error}</div>}
            <div className="row">
              <button onClick={() => void publish()} disabled={busy}>
                {busy ? 'Publishing…' : changes ? `Publish ${changes} change${changes === 1 ? '' : 's'} to the app` : 'Confirm these times'}
              </button>
              <button className="secondary" onClick={() => void keepOurs()} disabled={busy}>Keep our times</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Ticked times are added or removed; every time that matches is marked “Verified from this week’s bulletin”.
            </p>
          </section>
        )}
      </div>

      <div className="verify-right" ref={viewer} aria-label="The bulletin">
        {reading.details?.page ? (() => {
          // The part of the page around the schedule (site menus and footers left out), unless asked for all of it.
          const page = reading.details.page;
          const used = (reading.details.items ?? []).map((it) => it.line);
          const from = wholePage || !used.length ? 0 : Math.max(0, Math.min(...used) - 12);
          const to = wholePage || !used.length ? page.length : Math.min(page.length, Math.max(...used) + 12);
          return (
            <div className="verify-text">
              <div className="small muted verify-page-label">The parish’s web page, as the reader saw it</div>
              {from > 0 && <button className="quiet small" onClick={() => setWholePage(true)}>Show the whole page</button>}
              {page.slice(from, to).map((text, n) => {
                const k = `1:${from + n + 1}`;
                return (
                  <div key={k} className={`verify-textline${highlight.all.has(k) ? ' hl' : ''}${highlight.strong.has(k) ? ' strong' : ''}`}>{text}</div>
                );
              })}
              {to < page.length && !wholePage && <button className="quiet small" onClick={() => setWholePage(true)}>Show the whole page</button>}
            </div>
          );
        })() : pictures === null ? <p className="muted" style={{ padding: 16 }}>Loading the bulletin…</p> : pictures.length === 0 ? (
          reading.url ? <iframe title="Bulletin" src={`${reading.url}#page=${reading.details?.items?.[0]?.page ?? 1}`} className="verify-frame" /> :
            <p className="muted" style={{ padding: 16 }}>No copy of this bulletin was kept.</p>
        ) : (
          pictures.map((p) => (
            <div key={p.page} className="verify-page">
              <div className="small muted verify-page-label">Page {p.page}</div>
              <div className="verify-sheet">
                <img src={p.url} alt={`Bulletin page ${p.page}`} width={p.width} height={p.height} />
                {Object.entries(p.lines).map(([line, [x1, y1, x2, y2]]) => {
                  const k = `${p.page}:${line}`;
                  if (!highlight.all.has(k)) return null;
                  return (
                    <span
                      key={k}
                      className={`mark${highlight.strong.has(k) ? ' strong' : ''}`}
                      style={{ left: `${(x1 / p.width) * 100}%`, top: `${(y1 / p.height) * 100}%`, width: `${((x2 - x1) / p.width) * 100}%`, height: `${((y2 - y1) / p.height) * 100}%` }}
                    />
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
