import { formatDate, SERVICE_LABELS } from '@parish/shared/display';
import { upcomingFeasts } from '@parish/shared/liturgical';
import { SERVICE_TYPES, type ServiceType } from '@parish/shared/types';
import { useMemo, useState } from 'react';
import { describeService } from '../lib/describe';
import { must, supabase, type Occasion, type SeasonRow, type ServiceRow } from '../lib/db';
import { emptyDraft } from '../lib/drafts';
import { OCCASION_LABELS } from '../lib/labels';
import { ServiceForm } from './ServiceForm';

interface Template {
  key: string;
  label: string;
  name: string;
  occasion: Occasion;
  start: string;
  end: string;
  replaces: boolean;
}

function addDays(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

/** First Monday of September (Labour Day). */
function labourDay(year: number): string {
  for (let d = 1; d <= 7; d++) if (new Date(Date.UTC(year, 8, d)).getUTCDay() === 1) return `${year}-09-0${d}`;
  return `${year}-09-01`;
}

function templates(today: string): Template[] {
  const feasts = upcomingFeasts(today, 400);
  const holyWeek = feasts.find((f) => f.occasion === 'HOLY_WEEK' && f.endDate !== f.date);
  const easter = feasts.find((f) => f.occasion === 'EASTER');
  const christmasEve = feasts.find((f) => f.name === 'Christmas Eve');
  const year = Number(today.slice(0, 4));
  const summerYear = today > `${year}-08-31` ? year + 1 : year;
  const list: Template[] = [];
  if (holyWeek && easter) {
    list.push({
      key: 'holy-week', label: `Holy Week & Easter ${easter.date.slice(0, 4)}`, name: `Holy Week ${easter.date.slice(0, 4)}`,
      occasion: 'HOLY_WEEK', start: holyWeek.date, end: easter.date, replaces: true,
    });
  }
  if (christmasEve) {
    list.push({
      key: 'christmas', label: `Christmas ${christmasEve.date.slice(0, 4)}`, name: `Christmas ${christmasEve.date.slice(0, 4)}`,
      occasion: 'CHRISTMAS', start: christmasEve.date, end: addDays(christmasEve.date, 8), replaces: false,
    });
  }
  list.push({
    key: 'summer', label: `Summer ${summerYear}`, name: `Summer schedule ${summerYear}`,
    occasion: 'SUMMER', start: `${summerYear}-07-01`, end: labourDay(summerYear), replaces: true,
  });
  list.push({ key: 'custom', label: 'Something else', name: '', occasion: 'OTHER', start: today, end: today, replaces: false });
  return list;
}

/**
 * Seasons: a date range with its own times (Holy Week, Christmas, summer hours). If it replaces
 * the regular schedule, the parish's regular times don't happen during it.
 */
export function SeasonsEditor({
  parishId,
  parishLanguage,
  seasons,
  services,
  onChange,
}: {
  parishId: string;
  parishLanguage: string;
  seasons: SeasonRow[];
  services: ServiceRow[];
  onChange: (message: string) => Promise<void>;
}) {
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const tpl = useMemo(() => templates(today), [today]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [occasion, setOccasion] = useState<Occasion>('OTHER');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [replaces, setReplaces] = useState(false);
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addingTimeTo, setAddingTimeTo] = useState<string | null>(null);

  const applyTemplate = (t: Template) => {
    setName(t.name);
    setOccasion(t.occasion);
    setStart(t.start);
    setEnd(t.end);
    setReplaces(t.replaces);
    setTypes([]);
    setAdding(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Give the season a name, e.g. “Holy Week 2027”.');
    if (end < start) return setError('The end date must be on or after the start date.');
    try {
      must(await supabase.from('schedule_season').insert({
        parish_id: parishId, name: name.trim(), occasion, start_date: start, end_date: end,
        replaces_regular: replaces, replaced_types: replaces && types.length ? types : null,
        source_type: 'bulletin', last_verified_at: new Date().toISOString(),
      }));
      setAdding(false);
      setError(null);
      await onChange('Season added. Now add its times.');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const upcoming = seasons.filter((s) => s.end_date >= today);
  const past = seasons.filter((s) => s.end_date < today);

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Seasons</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Holy Week, Christmas, summer hours: dates with their own times. A season can replace the regular schedule while it lasts.
          </p>
        </div>
      </div>

      {!adding && (
        <div className="row">
          {tpl.map((t) => (
            <button key={t.key} className="secondary" onClick={() => applyTemplate(t)}>+ {t.label}</button>
          ))}
        </div>
      )}

      {adding && (
        <form className="panel" onSubmit={save}>
          <h3>Add a season</h3>
          <div className="grid2">
            <label className="field">Name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Holy Week 2027" /></label>
            <label className="field">
              Occasion
              <select value={occasion} onChange={(e) => setOccasion(e.target.value as Occasion)}>
                {Object.entries(OCCASION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
          <div className="grid2">
            <label className="field">From <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="field">Until <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <label className="check">
            <input type="checkbox" checked={replaces} onChange={(e) => setReplaces(e.target.checked)} />
            Replaces the regular schedule during these dates
          </label>
          {replaces && (
            <div className="stack" style={{ paddingLeft: 28 }}>
              <span className="small muted">Only for these kinds (leave all unticked to replace everything):</span>
              <div className="days">
                {SERVICE_TYPES.filter((t) => t !== 'OTHER').map((t) => (
                  <label key={t} className={types.includes(t) ? 'on' : ''}>
                    <input type="checkbox" checked={types.includes(t)} onChange={() => setTypes(types.includes(t) ? types.filter((x) => x !== t) : [...types, t])} />
                    {SERVICE_LABELS[t]}
                  </label>
                ))}
              </div>
            </div>
          )}
          {error && <div className="banner error">{error}</div>}
          <div className="row">
            <button type="submit">Add season</button>
            <button type="button" className="secondary" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}

      {upcoming.length === 0 && !adding && <p className="muted">No upcoming seasons.</p>}
      {upcoming.map((s) => {
        const own = services.filter((x) => x.season_id === s.id);
        return (
          <div key={s.id} className="panel" style={{ borderWidth: 1 }}>
            <div className="card-head">
              <div>
                <h3>{s.name}</h3>
                <div className="small muted">
                  {formatDate(s.start_date)}{s.end_date !== s.start_date ? ` – ${formatDate(s.end_date)}` : ''}
                  {' · '}
                  {s.replaces_regular
                    ? `Replaces the regular ${s.replaced_types?.length ? s.replaced_types.map((t) => SERVICE_LABELS[t].toLowerCase()).join(', ') : 'schedule'}`
                    : 'In addition to the regular schedule'}
                </div>
              </div>
              <button
                className="danger"
                onClick={async () => {
                  if (!window.confirm(`Delete “${s.name}” and its ${own.length} time(s)?`)) return;
                  must(await supabase.from('schedule_season').delete().eq('id', s.id));
                  await onChange('Season deleted.');
                }}
              >
                Delete season
              </button>
            </div>
            {own.length === 0 && <p className="muted small" style={{ margin: 0 }}>No times yet. Add the times from the bulletin.</p>}
            {own.map((x) => (
              <div key={x.id} className="row" style={{ justifyContent: 'space-between' }}>
                <span>{describeService(x)}{x.notes ? <span className="muted small"> · {x.notes}</span> : null}</span>
                <button
                  className="quiet"
                  onClick={async () => {
                    if (!window.confirm(`Delete “${describeService(x)}”?`)) return;
                    must(await supabase.from('service').delete().eq('id', x.id));
                    await onChange('Time deleted.');
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
            {addingTimeTo === s.id ? (
              <ServiceForm
                title={`Add a time to ${s.name}`}
                defaultDate={s.start_date}
                initial={{ ...emptyDraft('MASS', parishLanguage), season_id: s.id }}
                masses={services.filter((x) => x.season_id === s.id)}
                onCancel={() => setAddingTimeTo(null)}
                onSave={async (row) => {
                  must(await supabase.from('service').insert({ ...row, parish_id: parishId, season_id: s.id }));
                  setAddingTimeTo(null);
                  await onChange('Time added to the season.');
                }}
              />
            ) : (
              <div className="row"><button className="secondary" onClick={() => setAddingTimeTo(s.id)}>+ Add a time to this season</button></div>
            )}
          </div>
        );
      })}
      {past.length > 0 && <p className="small muted">{past.length} past season(s) kept for records.</p>}
    </section>
  );
}
