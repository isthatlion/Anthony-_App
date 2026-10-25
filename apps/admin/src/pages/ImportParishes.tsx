import {
  FIELD_LABELS, PROVINCE_TIMEZONES, candidatesFromRows, guessColumns, parseCsv, parsePastedList, sameParish,
  type Field, type ParishCandidate,
} from '@parish/shared/parish-import';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPicker } from '../components/MapPicker';
import { must, point, slugify, supabase, type Diocese } from '../lib/db';
import { geocodeAddress } from '../lib/geocode';

interface Existing {
  id: string;
  name: string;
  city: string;
  lat: number | null;
  lng: number | null;
  slug: string;
  diocese_id: string;
}

interface Row extends ParishCandidate {
  key: number;
  include: boolean;
  /** Where the pin came from: the list itself, the street address, or only the town (check it). */
  pin: 'list' | 'address' | 'town' | 'manual' | null;
  duplicateOf: Existing | null;
  /** Another row in this list for the same parish. */
  repeatOf: number | null;
}

const PROVINCES = ['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU'];
/** Nominatim's usage policy: at most one lookup a second. */
const LOOKUP_GAP_MS = 1100;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Import parishes: choose an archdiocese and one of its dioceses, paste the diocese's parish
 * list (or upload a spreadsheet), check what was read, place each parish on the map, and add
 * them to Anthony: name, address, map pin, phone, email and website. No Mass times.
 */
export function ImportParishes() {
  const [params] = useSearchParams();
  const [dioceses, setDioceses] = useState<Diocese[]>([]);
  const [existing, setExisting] = useState<Existing[]>([]);
  const [archId, setArchId] = useState('');
  const [dioceseId, setDioceseId] = useState('');
  const [mode, setMode] = useState<'paste' | 'csv'>('paste');
  const [text, setText] = useState('');
  const [csv, setCsv] = useState<string[][] | null>(null);
  const [columns, setColumns] = useState<Field[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [locating, setLocating] = useState<{ done: number; total: number } | null>(null);
  const stop = useRef(false);
  const [pinning, setPinning] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadExisting = async () => {
    setExisting(must(await supabase.from('parish').select('id, name, city, lat, lng, slug, diocese_id')) as Existing[]);
  };
  useEffect(() => {
    void (async () => {
      const list = must(await supabase.from('diocese').select('*').order('name')) as Diocese[];
      setDioceses(list);
      // Opened from a diocese's "Import parishes" button: start there.
      const chosen = list.find((d) => d.id === params.get('diocese'));
      if (chosen) {
        setArchId(chosen.parent_id ?? chosen.id);
        setDioceseId(chosen.id);
      }
      await loadExisting();
    })().catch((e: Error) => setError(e.message));
  }, []);

  const tops = dioceses.filter((d) => !d.parent_id);
  const children = dioceses.filter((d) => d.parent_id === archId);
  const diocese = dioceses.find((d) => d.id === dioceseId) ?? null;
  const inDiocese = existing.filter((p) => p.diocese_id === dioceseId).length;

  /** Marks rows already in Anthony, or listed twice. */
  const check = (list: Row[]): Row[] =>
    list.map((r, i) => {
      const duplicateOf = existing.find((p) => sameParish(r, p)) ?? null;
      const repeat = list.findIndex((o, j) => j < i && sameParish(r, o));
      return { ...r, duplicateOf, repeatOf: repeat >= 0 ? list[repeat]!.key : null, include: r.include && !duplicateOf && repeat < 0 };
    });

  const read = () => {
    setResult(null);
    const found = mode === 'paste' ? parsePastedList(text) : csv ? candidatesFromRows(csv, columns) : [];
    if (!found.length) return setError(mode === 'paste' ? 'No parishes found in the text. Each parish needs a name and an address, phone or website.' : 'No rows with a parish name.');
    setError(null);
    setRows(check(found.map((c, i) => ({
      ...c, province: c.province || diocese?.region || '', key: i, include: true, pin: c.lat != null && c.lng != null ? 'list' : null, duplicateOf: null, repeatOf: null,
    }))));
  };

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /** Finds each ticked parish without a pin on the map, one lookup a second. */
  const locate = async () => {
    if (!rows) return;
    stop.current = false;
    const todo = rows.filter((r) => r.include && r.lat == null);
    setLocating({ done: 0, total: todo.length });
    let current = rows;
    for (const [n, r] of todo.entries()) {
      if (stop.current) break;
      const town = [r.city, r.province].filter(Boolean).join(', ');
      let pin: Row['pin'] = null;
      let hit = r.address ? (await geocodeAddress([r.address, town, r.postalCode].filter(Boolean).join(', ')).catch(() => []))[0] : undefined;
      if (hit) pin = 'address';
      else if (town) {
        await wait(LOOKUP_GAP_MS);
        hit = (await geocodeAddress(town).catch(() => []))[0];
        if (hit) pin = 'town';
      }
      current = current.map((x) => (x.key === r.key && hit ? { ...x, lat: Math.round(hit.lat * 1e6) / 1e6, lng: Math.round(hit.lng * 1e6) / 1e6, pin } : x));
      setRows(current);
      setLocating({ done: n + 1, total: todo.length });
      await wait(LOOKUP_GAP_MS);
    }
    // Pins can reveal more duplicates (same place, town spelled differently).
    setRows(check(current));
    setLocating(null);
  };

  const ready = rows?.filter((r) => r.include) ?? [];
  const problems = ready.filter((r) => !r.name.trim() || !r.city.trim() || !r.address.trim() || r.lat == null || !r.province);

  const importNow = async () => {
    if (!diocese || !ready.length || problems.length) return;
    setBusy(true);
    setError(null);
    try {
      const taken = new Set(existing.map((p) => p.slug));
      const unique = (base: string) => {
        let s = base || 'parish';
        for (let n = 2; taken.has(s); n++) s = `${base}-${n}`;
        taken.add(s);
        return s;
      };
      const parishes = ready.map((r) => ({
        diocese_id: diocese.id,
        slug: unique(slugify(`${r.name} ${r.city}`)),
        name: r.name.trim(),
        address_line: r.address.trim(),
        city: r.city.trim(),
        province: r.province,
        postal_code: r.postalCode.trim().toUpperCase() || null,
        country: 'CA',
        location: point(r.lat!, r.lng!),
        phone: r.phone.trim() || null,
        email: r.email.trim() || null,
        website: r.website.trim() || null,
        timezone: PROVINCE_TIMEZONES[r.province] ?? diocese.timezone,
        languages: r.province === 'QC' ? ['fr'] : ['en'],
        is_active: true,
      }));
      let added = 0;
      for (let i = 0; i < parishes.length; i += 50) {
        const created = must(await supabase.from('parish').insert(parishes.slice(i, i + 50)).select('id, website')) as { id: string; website: string | null }[];
        // Their websites become sources the weekly checks look after.
        const sites = created.filter((c) => c.website).map((c) => ({ parish_id: c.id, kind: 'website', url: c.website, label: 'Parish website', found_by: 'import', is_primary: true }));
        if (sites.length) must(await supabase.from('parish_source').insert(sites));
        added += created.length;
      }
      setResult(`${added} parishes added to ${diocese.name}. They show in the app now, with a note that their times aren’t in Anthony yet and buttons to call or visit their website.`);
      setRows(null);
      setText('');
      setCsv(null);
      await loadExisting();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => ({
    total: rows?.length ?? 0,
    dup: rows?.filter((r) => r.duplicateOf || r.repeatOf != null).length ?? 0,
    pinned: ready.filter((r) => r.lat != null).length,
    town: ready.filter((r) => r.pin === 'town').length,
  }), [rows, ready]);

  return (
    <>
      <div className="card-head">
        <div>
          <h1>Import parishes</h1>
          <p className="muted" style={{ margin: 0 }}>
            Add a diocese’s parishes from its own parish list: names, addresses, map pins, phone, email and website. Mass times are added separately.
          </p>
        </div>
        <Link to="/dioceses" className="button secondary">Dioceses</Link>
      </div>
      {result && <div className="banner ok" role="status">{result}</div>}

      <section className="card">
        <h2>1. Which diocese?</h2>
        <div className="grid2">
          <label className="field">Archdiocese (or eparchy)
            <select value={archId} onChange={(e) => { setArchId(e.target.value); setDioceseId(e.target.value); setRows(null); }}>
              <option value="">Choose…</option>
              {tops.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label className="field">Diocese
            <select value={dioceseId} onChange={(e) => { setDioceseId(e.target.value); setRows(null); }} disabled={!archId}>
              {archId && <option value={archId}>{dioceses.find((d) => d.id === archId)?.name} itself</option>}
              {children.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        </div>
        {diocese && (
          <p className="small muted" style={{ margin: 0 }}>
            {inDiocese} parishes already in Anthony for {diocese.name}.{' '}
            {diocese.website ? <a href={diocese.website} target="_blank" rel="noreferrer">Diocese website ↗</a> : 'Find its “Find a parish” or “Parishes” page, then copy the list below.'}
          </p>
        )}
      </section>

      {diocese && (
        <section className="card">
          <h2>2. The parish list</h2>
          <div className="row">
            <label className="check"><input type="radio" checked={mode === 'paste'} onChange={() => setMode('paste')} /> Paste text from the diocese’s website</label>
            <label className="check"><input type="radio" checked={mode === 'csv'} onChange={() => setMode('csv')} /> Upload a spreadsheet (CSV)</label>
          </div>
          {mode === 'paste' ? (
            <label className="field">
              <span>Select the list on the diocese’s page, copy, and paste it here <span className="hint">(leave a blank line between parishes if you can)</span></span>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder={'St. Anne’s Parish\n123 Main Street\nBrampton, ON L6V 1A1\nTel: 905-555-0101\nwww.stanne-parish.example\n\nOur Lady of Fatima…'} />
            </label>
          ) : (
            <div className="stack">
              <label className="field">
                <span>Spreadsheet <span className="hint">(in Excel or Google Sheets: File → Save as / Download → CSV)</span></span>
                <input type="file" accept=".csv,text/csv" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const parsed = parseCsv(await f.text());
                  setCsv(parsed);
                  setColumns(guessColumns(parsed[0] ?? []));
                }} />
              </label>
              {csv && csv.length > 0 && (
                <div className="stack">
                  <span className="small" style={{ fontWeight: 600 }}>What is in each column? ({csv.length - 1} rows)</span>
                  <div className="grid2">
                    {csv[0]!.map((h, i) => (
                      <label key={i} className="field">
                        <span>“{h}” <span className="hint">e.g. {csv[1]?.[i] || '—'}</span></span>
                        <select value={columns[i]} onChange={(e) => setColumns((c) => c.map((x, j) => (j === i ? (e.target.value as Field) : x)))}>
                          {Object.entries(FIELD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {error && <div className="banner error" role="alert">{error}</div>}
          <div className="row"><button onClick={read} disabled={mode === 'paste' ? !text.trim() : !csv}>Read the list</button></div>
        </section>
      )}

      {rows && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>3. Check and import</h2>
              <p className="small muted" style={{ margin: 0 }}>
                {counts.total} read · {ready.length} ticked · {counts.dup} already in Anthony or listed twice (unticked) · {counts.pinned} of {ready.length} on the map
                {counts.town ? ` · ${counts.town} placed at the town only (check those pins)` : ''}
              </p>
            </div>
            {locating ? (
              <div className="row">
                <span className="small">Finding on the map… {locating.done} of {locating.total}</span>
                <button className="secondary" onClick={() => { stop.current = true; }}>Stop</button>
              </div>
            ) : (
              <button className="secondary" onClick={() => void locate()} disabled={!ready.some((r) => r.lat == null)}>
                Find {ready.filter((r) => r.lat == null).length} on the map
              </button>
            )}
          </div>

          <div className="import-table">
            {rows.map((r) => (
              <div key={r.key} className={`import-row${r.include ? '' : ' off'}`}>
                <input type="checkbox" checked={r.include} onChange={(e) => update(r.key, { include: e.target.checked })} aria-label={`Import ${r.name}`} />
                <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                  <div className="import-fields">
                    <input className="wide" value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} aria-label="Name" placeholder="Parish name" />
                    <input className="wide" value={r.address} onChange={(e) => update(r.key, { address: e.target.value })} aria-label="Street address" placeholder="Street address" />
                    <input value={r.city} onChange={(e) => update(r.key, { city: e.target.value })} aria-label="City" placeholder="City" />
                    <select value={r.province} onChange={(e) => update(r.key, { province: e.target.value })} aria-label="Province">
                      <option value="">Prov.</option>
                      {PROVINCES.map((p) => <option key={p}>{p}</option>)}
                    </select>
                    <input value={r.postalCode} onChange={(e) => update(r.key, { postalCode: e.target.value })} aria-label="Postal code" placeholder="Postal code" />
                    <input value={r.phone} onChange={(e) => update(r.key, { phone: e.target.value })} aria-label="Phone" placeholder="Phone" />
                    <input value={r.email} onChange={(e) => update(r.key, { email: e.target.value })} aria-label="Email" placeholder="Email" />
                    <input className="wide" value={r.website} onChange={(e) => update(r.key, { website: e.target.value })} aria-label="Website" placeholder="https://…" />
                  </div>
                  <div className="row small" style={{ gap: 8 }}>
                    {r.duplicateOf && <span className="pill warn">Already in Anthony: <Link to={`/parish/${r.duplicateOf.id}`}>{r.duplicateOf.name}</Link></span>}
                    {r.repeatOf != null && <span className="pill warn">Listed twice</span>}
                    {r.lat == null ? <span className="pill">Not on the map yet</span>
                      : r.pin === 'town' ? <span className="pill warn">Pin at the town only</span>
                      : <span className="pill ok">On the map</span>}
                    <button className="quiet small" onClick={() => setPinning(pinning === r.key ? null : r.key)}>{pinning === r.key ? 'Done' : r.lat == null ? 'Place on the map' : 'Check the pin'}</button>
                    <details className="small muted"><summary>What was read</summary><pre className="report">{r.source}</pre></details>
                  </div>
                  {pinning === r.key && (
                    <MapPicker
                      lat={r.lat ?? 43.65}
                      lng={r.lng ?? -79.38}
                      onChange={(la, ln) => update(r.key, { lat: Math.round(la * 1e6) / 1e6, lng: Math.round(ln * 1e6) / 1e6, pin: 'manual' })}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          {problems.length > 0 && (
            <div className="banner warn small">
              {problems.length} ticked {problems.length === 1 ? 'parish needs' : 'parishes need'} a name, street address, city, province and a pin on the map before importing:{' '}
              {problems.slice(0, 5).map((p) => p.name || '(no name)').join(', ')}{problems.length > 5 ? '…' : ''}
            </div>
          )}
          {error && <div className="banner error" role="alert">{error}</div>}
          <div className="row">
            <button onClick={() => void importNow()} disabled={busy || !!locating || !ready.length || problems.length > 0}>
              {busy ? 'Importing…' : `Import ${ready.length} parish${ready.length === 1 ? '' : 'es'} into ${diocese?.name ?? ''}`}
            </button>
            <button className="secondary" onClick={() => setRows(null)}>Start over</button>
          </div>
        </section>
      )}
    </>
  );
}
