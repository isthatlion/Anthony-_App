import { SERVICE_LABELS, deviceLocalDate, formatDate, formatTime, isStale, languageName } from '@parish/shared/display';
import { SERVICE_TYPES } from '@parish/shared/types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExceptionForm } from '../components/ExceptionForm';
import { MapPicker } from '../components/MapPicker';
import { geocodeAddress, type GeocodeHit } from '../lib/geocode';
import { SchedulePreview } from '../components/SchedulePreview';
import { describeService } from '../lib/describe';
import { ServiceForm } from '../components/ServiceForm';
import { SeasonsEditor } from '../components/SeasonsEditor';
import { SourcesEditor } from '../components/SourcesEditor';
import { draftFrom, emptyDraft } from '../lib/drafts';
import {
  PARISH_COLUMNS,
  must,
  point,
  slugify,
  supabase,
  type Diocese,
  type ExceptionRow,
  type ParishRow,
  type SeasonRow,
  type ServiceRow,
  type SourceRow,
} from '../lib/db';
import { regenerateParish } from '../lib/regenerate';
import { useAuth } from '../lib/auth-context';
import { ACCOUNT_STATUS_LABELS } from '../lib/labels';
import { TEAM_EMAIL } from '../lib/contact';
import { ChangeRequests } from '../components/ChangeRequests';
import { ConfirmButton } from '../components/ConfirmButton';
import { ConnectionNotice, GroupsAndEvents } from '../components/GroupsAndEvents';

const LANGS = ['en', 'fr', 'pl', 'pt', 'it', 'es', 'tl', 'ko', 'zh', 'yue', 'vi', 'ta', 'ml', 'uk', 'hr', 'hu', 'sk', 'lt', 'ar'];
const PROVINCES = ['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU'];

type Details = Omit<ParishRow, 'id' | 'lat' | 'lng'> & { lat: number | null; lng: number | null };

interface EditorData {
  dioceses: Diocese[];
  details: Details;
  services: ServiceRow[];
  exceptions: ExceptionRow[];
  seasons: SeasonRow[];
  sources: SourceRow[];
}

async function fetchEditorData(id: string, isNew: boolean): Promise<EditorData> {
  const dioceses = must(await supabase.from('diocese').select('*').order('name')) as Diocese[];
  if (isNew) return { dioceses, details: blankDetails(dioceses[0]), services: [], exceptions: [], seasons: [], sources: [] };
  const [p, services, exceptions, seasons, sources] = await Promise.all([
    supabase.from('parish').select(PARISH_COLUMNS).eq('id', id).single(),
    supabase.from('service').select('*').eq('parish_id', id).order('type').order('start_local'),
    supabase.from('schedule_exception').select('*').eq('parish_id', id).order('start_date'),
    supabase.from('schedule_season').select('*').eq('parish_id', id).order('start_date'),
    supabase.from('parish_source').select('*').eq('parish_id', id).order('is_primary', { ascending: false }).order('created_at'),
  ]);
  return {
    dioceses,
    details: must(p) as unknown as ParishRow,
    services: must(services) as ServiceRow[],
    exceptions: must(exceptions) as ExceptionRow[],
    seasons: must(seasons) as SeasonRow[],
    sources: must(sources) as SourceRow[],
  };
}

function blankDetails(d: Diocese | undefined): Details {
  return {
    diocese_id: d?.id ?? '', slug: '', name: '', address_line: '', city: '', province: 'ON', postal_code: null,
    country: 'CA', lat: null, lng: null, phone: null, website: null, email: null, timezone: d?.timezone ?? 'America/Toronto',
    languages: ['en'], notes: null, is_active: true, source_url: null, last_verified_at: null,
  };
}

export function ParishEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const { isAdmin, access } = useAuth();

  const [dioceses, setDioceses] = useState<Diocese[]>([]);
  const [details, setDetails] = useState<Details | null>(null);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [seasons, setSeasons] = useState<SeasonRow[]>([]);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [editing, setEditing] = useState<ServiceRow | 'new' | null>(null);
  const [addingException, setAddingException] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [hits, setHits] = useState<GeocodeHit[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [now, setNow] = useState(() => new Date());

  const flash = (text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4000);
  };

  const apply = useCallback((d: EditorData) => {
    setDioceses(d.dioceses);
    setDetails(d.details);
    setServices(d.services);
    setExceptions(d.exceptions);
    setSeasons(d.seasons);
    setSources(d.sources);
    setNow(new Date());
  }, []);

  const load = useCallback(async () => apply(await fetchEditorData(id!, isNew)), [apply, id, isNew]);

  useEffect(() => {
    let live = true;
    fetchEditorData(id!, isNew)
      .then((d) => live && apply(d))
      .catch((e: Error) => live && flash(e.message, 'error'));
    return () => {
      live = false;
    };
  }, [apply, id, isNew]);

  /** After any schedule edit: recompute upcoming times so the app updates immediately. */
  const afterScheduleChange = async (message: string) => {
    await load();
    const n = await regenerateParish(id!, details!.timezone);
    flash(`${message} The app now shows ${n} upcoming times for this parish.`);
  };

  const set = <K extends keyof Details>(k: K, v: Details[K]) => setDetails((d) => (d ? { ...d, [k]: v } : d));

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details) return;
    const issues: string[] = [];
    if (!details.name.trim()) issues.push('Enter the parish name.');
    if (!details.address_line.trim() || !details.city.trim()) issues.push('Enter the street address and city.');
    if (details.lat == null || details.lng == null) issues.push('Find the church on the map (use “Find on map”).');
    if (!details.diocese_id) issues.push('Choose a diocese. Add one first on the Dioceses page.');
    setProblems(issues);
    if (issues.length) return;

    setSavingDetails(true);
    try {
      const { lat, lng, ...rest } = details;
      const row = {
        ...rest,
        name: rest.name.trim(),
        slug: rest.slug || slugify(`${rest.name} ${rest.city}`),
        phone: rest.phone?.trim() || null,
        website: rest.website?.trim() || null,
        email: rest.email?.trim() || null,
        postal_code: rest.postal_code?.trim().toUpperCase() || null,
        notes: rest.notes?.trim() || null,
        location: point(lat!, lng!),
      };
      if (isNew) {
        const created = must(await supabase.from('parish').insert(row).select('id').single()) as { id: string };
        navigate(`/parish/${created.id}`, { replace: true });
        flash('Parish added. Now add its Mass and confession times below.');
      } else {
        must(await supabase.from('parish').update(row).eq('id', id!));
        const n = await regenerateParish(id!, details.timezone);
        flash(`Details saved. ${details.is_active ? `${n} upcoming times in the app.` : 'Parish is hidden from the app.'}`);
        await load();
      }
    } catch (err) {
      const msg = (err as Error).message;
      setProblems([/duplicate key.*slug/.test(msg) ? 'Another parish already uses this web address name. Change the “Short name” field.' : msg]);
    } finally {
      setSavingDetails(false);
    }
  };

  const findOnMap = async () => {
    if (!details) return;
    setHits(null);
    try {
      const q = [details.address_line, details.city, details.province, details.postal_code].filter(Boolean).join(', ');
      const results = await geocodeAddress(q);
      if (!results.length) flash('No match. Check the address, or click the map to place the pin.', 'error');
      if (results.length === 1) {
        set('lat', results[0]!.lat);
        set('lng', results[0]!.lng);
      } else setHits(results);
    } catch (e) {
      flash((e as Error).message, 'error');
    }
  };

  const grouped = useMemo(
    // Regular times only; seasonal ones are listed under their season.
    () =>
      SERVICE_TYPES.map((t) => ({ type: t, items: services.filter((s) => s.type === t && !s.season_id) })).filter((g) => g.items.length),
    [services],
  );

  if (!isAdmin && !access.parishes?.some((p) => p.id === id)) {
    return <div className="banner warn">This parish isn’t one of yours. <Link to="/">Back to your parishes</Link></div>;
  }
  if (!details) return <p className="muted">Loading…</p>;
  const today = deviceLocalDate(now);
  const upcomingExceptions = exceptions.filter((e) => e.end_date >= today);
  const pastExceptions = exceptions.filter((e) => e.end_date < today);

  return (
    <>
      <div className="card-head">
        <div>
          {isAdmin ? <Link to="/" className="small">← All parishes</Link>
            : (access.parishes?.length ?? 0) > 1 ? <Link to="/" className="small">← Your parishes</Link> : null}
          <h1>{isNew ? 'Add a parish' : details.name}</h1>
          {!isNew && <p className="muted" style={{ margin: 0 }}>{details.address_line}, {details.city}</p>}
        </div>
        {!isNew && isAdmin && (
          <div className="row">
            <Link className="button" to={`/check/${id}`}>Check against this week’s source</Link>
          </div>
        )}
      </div>

      {!isNew && <ConnectionNotice parishId={id!} />}

      {!isAdmin && !isNew && (
        <>
          <StillCorrect parishId={id!} services={services} onDone={async (m) => { await load(); flash(m); }} />
          <ContactDetails parishId={id!} phone={details.phone} website={details.website} onSaved={async () => { await load(); flash('Contact details saved.'); }} />
          <section className="card">
            <h2>Name, address and map</h2>
            <p className="small muted" style={{ margin: 0 }}>
              {details.name} · {details.address_line}, {details.city} · {dioceses.find((d) => d.id === details.diocese_id)?.name}
            </p>
            <ChangeRequests parishId={id!} dioceses={dioceses} current={{
              name: details.name, address_line: details.address_line, city: details.city, province: details.province,
              postal_code: details.postal_code, diocese_id: details.diocese_id, lat: details.lat, lng: details.lng,
            }} />
          </section>
        </>
      )}

      {/* ---------------- Details ---------------- */}
      {isAdmin && <form className="card" onSubmit={saveDetails}>
        <h2>Parish details</h2>
        <div className="grid2">
          <label className="field">Name <input value={details.name} onChange={(e) => set('name', e.target.value)} placeholder="St. Mary's Parish" required /></label>
          <label className="field">
            Diocese
            <select value={details.diocese_id} onChange={(e) => {
              const d = dioceses.find((x) => x.id === e.target.value);
              set('diocese_id', e.target.value);
              if (d) set('timezone', d.timezone);
            }}>
              {dioceses.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid2">
          <label className="field">Street address <input value={details.address_line} onChange={(e) => set('address_line', e.target.value)} placeholder="65 Bond Street" required /></label>
          <label className="field">City or town <input value={details.city} onChange={(e) => set('city', e.target.value)} placeholder="Toronto" required /></label>
        </div>
        <div className="grid2">
          <label className="field">
            Province
            <select value={details.province} onChange={(e) => set('province', e.target.value)}>
              {PROVINCES.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="field">Postal code <input value={details.postal_code ?? ''} onChange={(e) => set('postal_code', e.target.value)} placeholder="M5B 1X5" /></label>
        </div>

        <div className="stack">
          <div className="row">
            <button type="button" className="secondary" onClick={findOnMap} disabled={!details.address_line || !details.city}>📍 Find on map</button>
            <span className="small muted">
              {details.lat != null ? 'Check the pin is on the church. Drag it or click the map to adjust.' : 'Uses the address above (OpenStreetMap).'}
            </span>
          </div>
          {hits && hits.length > 1 && (
            <div className="banner">
              <strong>Which one?</strong>
              {hits.map((h) => (
                <div key={`${h.lat},${h.lng}`}>
                  <button type="button" className="quiet" onClick={() => { set('lat', h.lat); set('lng', h.lng); setHits(null); }}>{h.label}</button>
                </div>
              ))}
            </div>
          )}
          {details.lat != null && details.lng != null && (
            <MapPicker lat={details.lat} lng={details.lng} onChange={(la, ln) => { set('lat', Math.round(la * 1e6) / 1e6); set('lng', Math.round(ln * 1e6) / 1e6); }} />
          )}
        </div>

        <div className="grid2">
          <label className="field">Phone <input type="tel" value={details.phone ?? ''} onChange={(e) => set('phone', e.target.value)} placeholder="416-364-0234" /></label>
          <label className="field">Website <input type="url" value={details.website ?? ''} onChange={(e) => set('website', e.target.value)} placeholder="https://…" /></label>
        </div>

        <div className="stack">
          <span className="small" style={{ fontWeight: 600 }}>Languages of Mass</span>
          <div className="days" role="group" aria-label="Languages">
            {[...new Set([...LANGS, ...details.languages])].map((l) => {
              const on = details.languages.includes(l);
              return (
                <label key={l} className={on ? 'on' : ''}>
                  <input type="checkbox" checked={on} onChange={() => set('languages', on ? details.languages.filter((x) => x !== l) : [...details.languages, l])} />
                  {languageName(l)}
                </label>
              );
            })}
          </div>
        </div>

        <label className="field">Note shown on the parish page <span className="hint">Optional</span>
          <textarea value={details.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Confession times are not published online; call the parish office." />
        </label>

        <details>
          <summary className="small muted" style={{ cursor: 'pointer' }}>More settings</summary>
          <div className="grid2" style={{ marginTop: 12 }}>
            <label className="field">Short name <span className="hint">Used in links. Leave blank to create it from the name.</span>
              <input value={details.slug} onChange={(e) => set('slug', slugify(e.target.value))} placeholder={slugify(`${details.name} ${details.city}`)} />
            </label>
            <label className="field">Time zone
              <select value={details.timezone} onChange={(e) => set('timezone', e.target.value)}>
                {Intl.supportedValuesOf('timeZone').filter((z) => z.startsWith('America/')).map((z) => <option key={z}>{z}</option>)}
              </select>
            </label>
            <label className="field">Email <input type="email" value={details.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
            <label className="field">Main source <span className="hint">Bulletin or schedule page</span>
              <input type="url" value={details.source_url ?? ''} onChange={(e) => set('source_url', e.target.value)} />
            </label>
          </div>
        </details>

        <label className="check">
          <input type="checkbox" checked={!details.is_active} onChange={(e) => set('is_active', !e.target.checked)} />
          Hide this parish from the app (closed, merged, or not ready yet)
        </label>

        {problems.length ? <div className="banner error" role="alert">{problems.map((p) => <div key={p}>{p}</div>)}</div> : null}
        <div className="row">
          <button type="submit" disabled={savingDetails}>{savingDetails ? 'Saving…' : isNew ? 'Add parish' : 'Save details'}</button>
        </div>
      </form>}

      {!isNew && (
        <>
          {isAdmin && <ParishManagers parishId={id!} />}
          <SourcesEditor parishId={id!} sources={sources} onChange={() => void load()} forManager={!isAdmin} />

          {/* ---------------- Regular times ---------------- */}
          <section className="card">
            <div className="card-head">
              <h2>Regular times</h2>
              {editing === null && <button onClick={() => setEditing('new')}>+ Add a time</button>}
            </div>

            {editing === 'new' && (
              <ServiceForm
                title="Add a time"
                initial={emptyDraft('MASS', details.languages[0] ?? 'en')}
                masses={services.filter((x) => !x.season_id)}
                onCancel={() => setEditing(null)}
                onSave={async (row) => {
                  must(await supabase.from('service').insert({ ...row, parish_id: id }));
                  setEditing(null);
                  await afterScheduleChange('Time added.');
                }}
              />
            )}

            {grouped.length === 0 && editing === null && <p className="muted">No times yet. Click “Add a time”.</p>}

            {grouped.map((g) => (
              <div key={g.type} className="stack">
                <h3>{SERVICE_LABELS[g.type]}</h3>
                <div>
                  {g.items.map((s) =>
                    editing !== 'new' && editing?.id === s.id ? (
                      <ServiceForm
                        key={s.id}
                        title={`Change: ${describeService(s, services)}`}
                        initial={draftFrom(s)}
                        masses={services.filter((x) => !x.season_id && x.id !== s.id)}
                        onCancel={() => setEditing(null)}
                        onSave={async (row) => {
                          must(await supabase.from('service').update(row).eq('id', s.id));
                          setEditing(null);
                          await afterScheduleChange('Time updated.');
                        }}
                      />
                    ) : (
                      <div key={s.id} className="service">
                        <div style={{ flex: 1 }}>
                          <div className="when">{describeService(s, services).replace(`${SERVICE_LABELS[s.type]} · `, '')}</div>
                          <div className="small muted">
                            {[s.language && languageName(s.language), s.is_vigil && 'Vigil', s.notes].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <div className="stack" style={{ justifyItems: 'end', gap: 4 }}>
                          {s.status !== 'live' ? <span className="pill">Hidden</span> : null}
                          <span className={isStale(s.last_verified_at, now) ? 'pill warn' : 'pill ok'}>
                            {s.last_verified_at ? `Checked ${formatDate(deviceLocalDate(new Date(s.last_verified_at)))}` : 'Never checked'}
                          </span>
                        </div>
                        <div className="row" style={{ gap: 4 }}>
                          <button className="secondary" onClick={() => setEditing(s)} disabled={editing !== null}>Edit</button>
                          <ConfirmButton
                            label="Delete"
                            disabled={editing !== null}
                            question="Delete this time? (To keep a record, Edit → “Hide from the app” instead.)"
                            onConfirm={async () => {
                              must(await supabase.from('service').delete().eq('id', s.id));
                              await afterScheduleChange('Time deleted.');
                            }}
                          />
                        </div>
                      </div>
                    ),
                  )}
                </div>
              </div>
            ))}
          </section>

          <SeasonsEditor
            parishId={id!}
            parishLanguage={details.languages[0] ?? 'en'}
            seasons={seasons}
            services={services}
            onChange={afterScheduleChange}
          />

          {/* ---------------- One-off changes ---------------- */}
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Schedule changes</h2>
                <p className="muted small" style={{ margin: 0 }}>Holidays, Holy Week, a moved Mass, an extra confession time.</p>
              </div>
              {!addingException && <button onClick={() => setAddingException(true)}>+ Add a change</button>}
            </div>
            {addingException && (
              <ExceptionForm
                services={services}
                onCancel={() => setAddingException(false)}
                onSave={async (row) => {
                  must(await supabase.from('schedule_exception').insert({ ...row, parish_id: id }));
                  setAddingException(false);
                  await afterScheduleChange('Change saved.');
                }}
              />
            )}
            {upcomingExceptions.length === 0 && !addingException && <p className="muted">No upcoming changes.</p>}
            {upcomingExceptions.map((e) => {
              const svc = services.find((s) => s.id === e.service_id);
              const what =
                e.kind === 'CANCELLED'
                  ? `Cancelled: ${svc ? describeService(svc) : 'everything at this parish'}`
                  : e.kind === 'REPLACED'
                    ? `Moved to ${formatTime(e.start_local!)}: ${svc ? describeService(svc) : ''}`
                    : `Extra ${SERVICE_LABELS[e.service_type ?? svc?.type ?? 'OTHER'].toLowerCase()} at ${formatTime(e.start_local!)}`;
              return (
                <div key={e.id} className="service">
                  <div className="when">{formatDate(e.start_date)}{e.end_date !== e.start_date ? ` – ${formatDate(e.end_date)}` : ''}</div>
                  <div style={{ flex: 1 }}>
                    <div>{what}</div>
                    {e.reason && <div className="small muted">{e.reason}</div>}
                  </div>
                  <ConfirmButton
                    label="Remove"
                    question="Remove this change?"
                    onConfirm={async () => {
                      must(await supabase.from('schedule_exception').delete().eq('id', e.id));
                      await afterScheduleChange('Change removed.');
                    }}
                  />
                </div>
              );
            })}
            {pastExceptions.length > 0 && <p className="small muted">{pastExceptions.length} past changes kept for records.</p>}
          </section>

          {/* ---------------- Groups & events ---------------- */}
          <GroupsAndEvents parishId={id!} onSaved={flash} />

          {/* ---------------- Delete ---------------- */}
          {!isAdmin && (
            <p style={{ margin: 0 }}><Link to="/request">Request access to another parish</Link></p>
          )}
          {isAdmin && <DeleteParish id={id!} name={details.name} onDeleted={() => navigate('/', { replace: true })} />}

          {/* ---------------- Preview ---------------- */}
          <section className="card">
            <h2>Preview</h2>
            <SchedulePreview services={services} exceptions={exceptions} seasons={seasons} timezone={details.timezone} />
          </section>
        </>
      )}

      {toast && <div className={`banner toast ${toast.tone === 'ok' ? 'ok' : 'error'}`} role="status">{toast.text}</div>}
    </>
  );
}

/** Permanent removal, guarded by typing the parish name. Hiding is usually the better choice. */
function DeleteParish({ id, name, onDeleted }: { id: string; name: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="card" style={{ borderColor: 'var(--danger)' }}>
      <h2>Delete this parish</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Removes the parish and all its times, schedule changes, sources, check history and reports. This can’t be undone.
        If the parish closed or merged, consider “Hide this parish from the app” in the details instead.
      </p>
      {!open ? (
        <div className="row"><button className="danger" onClick={() => setOpen(true)}>Delete parish…</button></div>
      ) : (
        <div className="stack">
          <label className="field">
            Type the parish name to confirm: <strong>{name}</strong>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
          {error && <div className="banner error">{error}</div>}
          <div className="row">
            <button
              className="danger"
              disabled={typed.trim() !== name.trim() || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  must(await supabase.from('parish').delete().eq('id', id));
                  onDeleted();
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Deleting…' : 'Permanently delete'}
            </button>
            <button className="secondary" onClick={() => { setOpen(false); setTyped(''); }}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The parish's one-tap confirmation: nothing changed, the times shown are right. */
function StillCorrect({ parishId, services, onDone }: { parishId: string; services: ServiceRow[]; onDone: (message: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = services.map((s) => s.last_verified_at).filter(Boolean).sort().at(-1) ?? null;
  return (
    <section className="card still-correct">
      <div>
        <h2>Are these times still correct?</h2>
        <p className="muted small" style={{ margin: 0 }}>
          {last ? `Last confirmed ${new Date(last).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.` : 'Not confirmed yet.'} If nothing has changed, tell us with one tap. If something has, edit it below.
        </p>
      </div>
      {error && <div className="banner error">{error}</div>}
      <button
        className="big"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            must(await supabase.rpc('record_check', { p_parish_id: parishId, p_outcome: 'unchanged', p_source_type: 'parish_dashboard' }));
            await onDone('Thank you. The app now shows these times as confirmed by the parish today.');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Saving…' : '✓ Times are still correct'}
      </button>
    </section>
  );
}

/** What a parish manager can change on the parish record directly. The rest goes through a request. */
function ContactDetails({ parishId, phone, website, onSaved }: { parishId: string; phone: string | null; website: string | null; onSaved: () => Promise<void> }) {
  const [p, setP] = useState(phone ?? '');
  const [w, setW] = useState(website ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = p !== (phone ?? '') || w !== (website ?? '');
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (w.trim() && !/^https?:\/\/\S+$/.test(w.trim())) return setError('Enter the full website address, starting with https://');
        setBusy(true);
        setError(null);
        try {
          must(await supabase.from('parish').update({ phone: p.trim() || null, website: w.trim() || null }).eq('id', parishId));
          await onSaved();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Contact details</h2>
      <div className="grid2">
        <label className="field">Phone <input type="tel" value={p} onChange={(e) => setP(e.target.value)} placeholder="416-364-0234" /></label>
        <label className="field">Website <input type="url" value={w} onChange={(e) => setW(e.target.value)} placeholder="https://…" /></label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Questions? Email the Anthony team at <a href={`mailto:${TEAM_EMAIL}`}>{TEAM_EMAIL}</a>.
      </p>
      {error && <div className="banner error">{error}</div>}
      <div className="row"><button type="submit" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save contact details'}</button></div>
    </form>
  );
}

interface ManagerItem { account_id: string; account: { email: string; full_name: string | null; status: keyof typeof ACCOUNT_STATUS_LABELS } }

/** Admin view: who looks after this parish. */
function ParishManagers({ parishId }: { parishId: string }) {
  const [items, setItems] = useState<ManagerItem[] | null>(null);
  useEffect(() => {
    void supabase
      .from('parish_manager')
      .select('account_id, account!parish_manager_account_id_fkey(email, full_name, status)')
      .eq('parish_id', parishId)
      .then(({ data }) => setItems((data ?? []) as unknown as ManagerItem[]));
  }, [parishId]);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Parish managers</h2>
        <Link className="button secondary" to="/accounts">+ Add a manager</Link>
      </div>
      {items === null ? <p className="muted">Loading…</p> : items.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>Nobody from the parish manages this page yet.</p>
      ) : (
        items.map((m) => (
          <div key={m.account_id} className="service">
            <Link to={`/accounts?account=${m.account_id}`} style={{ flex: 1 }}>{m.account.full_name || m.account.email}</Link>
            <span className="small muted">{m.account.full_name ? m.account.email : ''}</span>
            <span className={`pill ${ACCOUNT_STATUS_LABELS[m.account.status].tone}`}>{ACCOUNT_STATUS_LABELS[m.account.status].label}</span>
          </div>
        ))
      )}
    </section>
  );
}
