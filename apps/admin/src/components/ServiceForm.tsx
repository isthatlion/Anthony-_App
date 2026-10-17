import { SERVICE_LABELS, languageName, singleDate } from '@parish/shared/display';
import {
  DAYS,
  DAY_NAMES,
  ORDINAL_NAMES,
  checkServiceForm,
  durationBetween,
  endTime,
  patternToRrule,
  rruleToPattern,
  type Day,
  type Ordinal,
  type Pattern,
} from '@parish/shared/schedule-form';
import { SERVICE_TYPES, type ServiceType } from '@parish/shared/types';
import { useState } from 'react';
import type { ServiceRow } from '../lib/db';
import type { LiturgicalForm, Rite, SourceType } from '../lib/db';
import type { ServiceDraft } from '../lib/drafts';
import { describeService } from '../lib/describe';
import { FORM_LABELS, RITE_LABELS, SOURCE_LABELS } from '../lib/labels';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COMMON_LANGUAGES = ['en', 'fr', 'pl', 'pt', 'it', 'es', 'tl', 'ko', 'zh', 'yue', 'vi', 'ta', 'ml', 'uk', 'hr', 'hu', 'sk', 'lt', 'ar', 'la'];

/**
 * Add or change one recurring time. Days are checkboxes; nobody types RRULE syntax.
 * Calls onSave with a row ready to insert/update.
 */
export function ServiceForm({
  initial,
  title,
  onSave,
  onCancel,
  defaultDate,
  masses = [],
}: {
  initial: ServiceDraft;
  title: string;
  /** Suggested date for "On one date", e.g. the first day of a season. */
  defaultDate?: string;
  onSave: (row: Omit<ServiceRow, 'id' | 'parish_id' | 'confidence'>) => Promise<void>;
  onCancel: () => void;
  /** The parish's Masses, so a time can be set "after the 12:10 PM Mass". */
  masses?: ServiceRow[];
}) {
  const [type, setType] = useState<ServiceType>(initial.type);
  const initialDate = singleDate({ rrule: initial.rrule, validFrom: initial.valid_from, validUntil: initial.valid_until });
  // "On one date" (e.g. Christmas Eve) is stored as FREQ=DAILY limited to that single day.
  const [oneDate, setOneDate] = useState<string | null>(initialDate);
  const [pattern, setPattern] = useState<Pattern>(initialDate ? { kind: 'weekly', days: ['SU'], months: [] } : rruleToPattern(initial.rrule));
  const [start, setStart] = useState(initial.start_local ?? '10:00');
  const [end, setEnd] = useState(endTime(initial.start_local ?? '10:00', initial.duration_min));
  const [language, setLanguage] = useState(initial.language ?? 'en');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [vigil, setVigil] = useState(initial.is_vigil);
  const [validFrom, setValidFrom] = useState(initialDate ? '' : initial.valid_from ?? '');
  const [validUntil, setValidUntil] = useState(initialDate ? '' : initial.valid_until ?? '');
  const [source, setSource] = useState(initial.source_url ?? '');
  const [snippet, setSnippet] = useState(initial.source_snippet ?? '');
  const [hidden, setHidden] = useState(initial.status !== 'live');
  const [verified, setVerified] = useState(initial.verifiedToday);
  const [rite, setRite] = useState<Rite | ''>(initial.rite ?? '');
  const [form, setForm] = useState<LiturgicalForm | ''>(initial.form ?? '');
  const [sourceType, setSourceType] = useState<SourceType>(initial.source_type);
  const [sourceDate, setSourceDate] = useState(initial.source_date ?? '');
  const [showSeason, setShowSeason] = useState(
    (pattern.kind === 'weekly' || pattern.kind === 'monthly') && pattern.months.length > 0 ? true : !!(initial.valid_from || initial.valid_until),
  );
  // "Before or after a Mass": the database works out the clock time from the Mass.
  const linkable = masses.filter((m) => m.type === 'MASS' && m.rrule && m.start_local && !m.anchor_service_id && m.status === 'live');
  const [linked, setLinked] = useState(!!initial.anchor_service_id);
  const [anchorId, setAnchorId] = useState(initial.anchor_service_id ?? linkable[0]?.id ?? '');
  const [relation, setRelation] = useState<'before' | 'after'>(initial.anchor_relation ?? 'after');
  const [lead, setLead] = useState(initial.anchor_offset_min ?? 30);
  const [linkedEnd, setLinkedEnd] = useState(initial.end_local ?? '');
  const canLink = type !== 'MASS' && linkable.length > 0;
  const isLinked = canLink && linked;
  const chooseMass = (id: string) => {
    setAnchorId(id);
    // Start from the Mass's own days; narrow them after if needed.
    const m = linkable.find((x) => x.id === id);
    if (m?.rrule) setPattern(rruleToPattern(m.rrule));
  };
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const duration = durationBetween(start, end);
  const months = pattern.kind === 'weekly' || pattern.kind === 'monthly' ? pattern.months : [];

  const setMonths = (m: number[]) => {
    if (pattern.kind === 'weekly' || pattern.kind === 'monthly') setPattern({ ...pattern, months: m });
  };

  const toggleDay = (d: Day) => {
    if (pattern.kind !== 'weekly') return;
    setPattern({ ...pattern, days: pattern.days.includes(d) ? pattern.days.filter((x) => x !== d) : [...pattern.days, d] });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const checked: Pattern = oneDate !== null ? { kind: 'custom', rrule: 'FREQ=DAILY' } : pattern;
    const issues = checkServiceForm({
      pattern: checked, startLocal: isLinked ? '00:00' : start, durationMin: isLinked ? 30 : duration, notes,
      validFrom: oneDate ?? (validFrom || null), validUntil: oneDate ?? (validUntil || null),
    });
    if (oneDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(oneDate)) issues.push('Choose the date.');
    if (isLinked && !anchorId) issues.push('Choose the Mass.');
    if (isLinked && relation === 'before' && !(lead > 0 && lead <= 180)) issues.push('Enter how many minutes before Mass (1–180).');
    setProblems(issues);
    if (issues.length) return;
    setSaving(true);
    try {
      const none = pattern.kind === 'none';
      await onSave({
        type,
        rrule: oneDate !== null ? 'FREQ=DAILY' : patternToRrule(pattern),
        start_local: none ? null : start,
        duration_min: none ? 30 : duration,
        anchor_service_id: isLinked ? anchorId : null,
        anchor_relation: isLinked ? relation : null,
        anchor_offset_min: isLinked && relation === 'before' ? lead : null,
        end_local: isLinked && relation === 'after' && linkedEnd ? linkedEnd : null,
        language: language || null,
        notes: notes.trim() || null,
        is_vigil: type === 'MASS' && vigil,
        by_appointment: none && /appointment|request/i.test(notes),
        valid_from: oneDate ?? (validFrom || null),
        valid_until: oneDate ?? (validUntil || null),
        source_url: source.trim() || null,
        source_snippet: snippet.trim() || null,
        last_verified_at: verified ? new Date().toISOString() : initial.last_verified_at,
        status: hidden ? 'retired' : 'live',
        source_type: sourceType,
        source_date: sourceDate || null,
        rite: rite || null,
        form: type === 'MASS' && (rite === '' || rite === 'ROMAN') ? form || null : null,
        season_id: initial.season_id,
      });
    } catch (err) {
      setProblems([(err as Error).message]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit}>
      <div className="card-head">
        <h3>{title}</h3>
      </div>

      <div className="grid2">
        <label className="field">
          What
          <select value={type} onChange={(e) => setType(e.target.value as ServiceType)}>
            {SERVICE_TYPES.map((t) => (
              <option key={t} value={t}>{SERVICE_LABELS[t]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Language
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            {[...new Set([language, ...COMMON_LANGUAGES])].filter(Boolean).map((l) => (
              <option key={l} value={l}>{languageName(l)}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>How often</legend>
        <div className="row">
          <label className="check">
            <input type="radio" checked={oneDate === null && pattern.kind === 'weekly'} onChange={() => { setOneDate(null); setPattern({ kind: 'weekly', days: ['SU'], months }); }} />
            Every week
          </label>
          <label className="check">
            <input type="radio" checked={oneDate === null && pattern.kind === 'monthly'} onChange={() => { setOneDate(null); setPattern({ kind: 'monthly', ordinal: 1, day: 'FR', months }); }} />
            Once a month (e.g. First Friday)
          </label>
          <label className="check">
            <input type="radio" checked={oneDate === null && pattern.kind === 'none'} onChange={() => { setOneDate(null); setPattern({ kind: 'none' }); }} />
            No fixed time
          </label>
          <label className="check">
            <input type="radio" checked={oneDate !== null} onChange={() => { setOneDate(defaultDate ?? ''); setPattern({ kind: 'weekly', days: ['SU'], months: [] }); }} />
            On one date (Christmas Eve, Good Friday…)
          </label>
          {pattern.kind === 'custom' ? <span className="pill warn">Advanced rule</span> : null}
        </div>
      </fieldset>

      {oneDate !== null && (
        <label className="field" style={{ maxWidth: 260 }}>
          Date
          <input type="date" value={oneDate} onChange={(e) => setOneDate(e.target.value)} required />
        </label>
      )}

      {oneDate === null && pattern.kind === 'weekly' && (
        <div className="stack">
          <span className="small" style={{ fontWeight: 600 }}>On these days</span>
          <div className="days" role="group" aria-label="Days of the week">
            {DAYS.map((d) => (
              <label key={d} className={pattern.days.includes(d) ? 'on' : ''}>
                <input type="checkbox" checked={pattern.days.includes(d)} onChange={() => toggleDay(d)} aria-label={DAY_NAMES[d]} />
                {DAY_NAMES[d].slice(0, 3)}
              </label>
            ))}
          </div>
          <div className="row small">
            <button type="button" className="quiet" onClick={() => setPattern({ ...pattern, days: ['MO', 'TU', 'WE', 'TH', 'FR'] })}>Mon–Fri</button>
            <button type="button" className="quiet" onClick={() => setPattern({ ...pattern, days: ['MO', 'TU', 'WE', 'TH', 'FR', 'SA'] })}>Mon–Sat</button>
            <button type="button" className="quiet" onClick={() => setPattern({ ...pattern, days: [...DAYS] })}>Every day</button>
          </div>
        </div>
      )}

      {oneDate === null && pattern.kind === 'monthly' && (
        <div className="row">
          <select aria-label="Which week" value={pattern.ordinal} onChange={(e) => setPattern({ ...pattern, ordinal: Number(e.target.value) as Ordinal })} style={{ width: 140 }}>
            {Object.entries(ORDINAL_NAMES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
          <select aria-label="Day" value={pattern.day} onChange={(e) => setPattern({ ...pattern, day: e.target.value as Day })} style={{ width: 160 }}>
            {DAYS.map((d) => <option key={d} value={d}>{DAY_NAMES[d]}</option>)}
          </select>
          <span className="muted">of every month</span>
        </div>
      )}

      {pattern.kind === 'custom' && (
        <label className="field">
          Rule (RRULE)
          <span className="hint">This time uses a rule the simple form can’t show. Edit carefully, or switch to “Every week”.</span>
          <input value={pattern.rrule} onChange={(e) => setPattern({ kind: 'custom', rrule: e.target.value })} />
        </label>
      )}

      {canLink && pattern.kind !== 'none' && oneDate === null && (
        <div className="row">
          <label className="check">
            <input type="radio" checked={!linked} onChange={() => setLinked(false)} />
            At a set time
          </label>
          <label className="check">
            <input type="radio" checked={linked} onChange={() => { setLinked(true); chooseMass(anchorId || linkable[0]!.id); }} />
            Before or after a Mass (e.g. “following the 12:10 PM Mass”)
          </label>
        </div>
      )}

      {isLinked && pattern.kind !== 'none' && (
        <div className="stack">
          <div className="row">
            <select aria-label="Before or after" value={relation} onChange={(e) => setRelation(e.target.value as 'before' | 'after')} style={{ width: 120 }}>
              <option value="after">After</option>
              <option value="before">Before</option>
            </select>
            <select aria-label="Which Mass" value={anchorId} onChange={(e) => chooseMass(e.target.value)}>
              {linkable.map((m) => <option key={m.id} value={m.id}>{describeService(m)}</option>)}
            </select>
          </div>
          {relation === 'before' ? (
            <label className="field" style={{ maxWidth: 260 }}>
              Starts this many minutes before Mass <span className="hint">Ends when Mass begins</span>
              <input type="number" min={1} max={180} value={lead} onChange={(e) => setLead(Number(e.target.value))} />
            </label>
          ) : (
            <label className="field" style={{ maxWidth: 260 }}>
              Ends at <span className="hint">Optional. If blank: adoration 1 hour, confession 30 min, Rosary 20 min</span>
              <input type="time" value={linkedEnd} onChange={(e) => setLinkedEnd(e.target.value)} />
            </label>
          )}
          <span className="small muted">
            Starts when the Mass ends: weekday Masses are taken as 30 minutes, Saturday-evening and Sunday Masses as 60.
            If the Mass time changes, this time follows it. The app marks it as approximate.
          </span>
        </div>
      )}

      {pattern.kind !== 'none' && !isLinked && (
        <div className="grid2">
          <label className="field">
            Starts
            <input type="time" value={start} onChange={(e) => { const d = duration; setStart(e.target.value); if (e.target.value) setEnd(endTime(e.target.value, d)); }} required />
          </label>
          <label className="field">
            Ends <span className="hint">{type === 'MASS' ? 'Approximate is fine' : 'When the priest stops hearing confessions, etc.'}</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </label>
        </div>
      )}

      {type === 'MASS' && pattern.kind !== 'none' && (
        <label className="check">
          <input type="checkbox" checked={vigil} onChange={(e) => setVigil(e.target.checked)} />
          Saturday evening vigil (anticipated Sunday Mass)
        </label>
      )}

      <label className="field">
        Note shown to people <span className="hint">Optional. e.g. “Also by appointment”, “Tamil/English”. For “before/after Mass”, choose that option above instead.</span>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={pattern.kind === 'none' ? 'Required: e.g. By appointment' : ''} />
      </label>

      {pattern.kind !== 'none' && oneDate === null && (
        <div className="stack">
          <label className="check">
            <input type="checkbox" checked={showSeason} onChange={(e) => { setShowSeason(e.target.checked); if (!e.target.checked) { setMonths([]); setValidFrom(''); setValidUntil(''); } }} />
            Only part of the year (summer schedule, Lent…)
          </label>
          {showSeason && (
            <div className="stack" style={{ paddingLeft: 28 }}>
              <span className="small muted">Every year in these months:</span>
              <div className="days" role="group" aria-label="Months">
                {MONTHS.map((m, i) => (
                  <label key={m} className={months.includes(i + 1) ? 'on' : ''}>
                    <input type="checkbox" checked={months.includes(i + 1)} onChange={() => setMonths(months.includes(i + 1) ? months.filter((x) => x !== i + 1) : [...months, i + 1])} />
                    {m}
                  </label>
                ))}
              </div>
              <span className="small muted">and/or only between these dates:</span>
              <div className="grid2">
                <label className="field">From <input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /></label>
                <label className="field">Until <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label>
              </div>
            </div>
          )}
        </div>
      )}

      {type === 'MASS' && (
        <div className="grid2">
          <label className="field">
            Rite <span className="hint">Leave as the parish’s own unless this Mass differs</span>
            <select value={rite} onChange={(e) => setRite(e.target.value as Rite | '')}>
              <option value="">Same as parish</option>
              {Object.entries(RITE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          {(rite === '' || rite === 'ROMAN') && (
            <label className="field">
              Form
              <select value={form} onChange={(e) => setForm(e.target.value as LiturgicalForm | '')}>
                <option value="">Not specified (usually Ordinary Form)</option>
                {Object.entries(FORM_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      <div className="grid2">
        <label className="field">
          Checked against
          <select value={sourceType} onChange={(e) => setSourceType(e.target.value as SourceType)}>
            {Object.entries(SOURCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          Date on the source <span className="hint">e.g. the bulletin’s Sunday</span>
          <input type="date" value={sourceDate} onChange={(e) => setSourceDate(e.target.value)} />
        </label>
      </div>

      <div className="grid2">
        <label className="field">
          Where this came from <span className="hint">Bulletin or web page link</span>
          <input type="url" value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://…" />
        </label>
        <label className="field">
          Exact wording in the source <span className="hint">Optional</span>
          <input value={snippet} onChange={(e) => setSnippet(e.target.value)} placeholder="Saturday 4:00 pm - 4:45 pm" />
        </label>
      </div>

      <div className="row">
        <label className="check">
          <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
          I checked this against the source today
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Hide from the app (keep for records)
        </label>
      </div>

      {problems.length ? (
        <div className="banner error" role="alert">
          {problems.map((p) => <div key={p}>{p}</div>)}
        </div>
      ) : null}

      <div className="row">
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save time'}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
