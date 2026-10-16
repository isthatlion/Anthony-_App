import { SERVICE_LABELS, formatTime } from '@parish/shared/display';
import { durationBetween, endTime } from '@parish/shared/schedule-form';
import { upcomingFeasts, type FeastOccasion } from '@parish/shared/liturgical';
import { SERVICE_TYPES, type ExceptionKind, type ServiceType } from '@parish/shared/types';
import { useState } from 'react';
import type { ExceptionRow, Occasion, ServiceRow } from '../lib/db';
import { OCCASION_LABELS } from '../lib/labels';
import { describeService } from '../lib/describe';

const KINDS: { value: ExceptionKind; label: string; help: string }[] = [
  { value: 'CANCELLED', label: 'Cancelled', help: 'A time won’t happen (or the whole parish is closed) on these dates.' },
  { value: 'REPLACED', label: 'Different time', help: 'A regular time moves to a different time on these dates.' },
  { value: 'ADDED', label: 'Extra service', help: 'A one-off, e.g. Good Friday confessions or a Christmas Eve Mass.' },
];

/** One-off schedule changes: holidays, Holy Week, a moved Mass, an extra confession time. */
export function ExceptionForm({
  services,
  onSave,
  onCancel,
}: {
  services: ServiceRow[];
  onSave: (row: Omit<ExceptionRow, 'id' | 'parish_id'>) => Promise<void>;
  onCancel: () => void;
}) {
  const live = services.filter((s) => s.status === 'live' && s.rrule);
  const [kind, setKind] = useState<ExceptionKind>('CANCELLED');
  const [serviceId, setServiceId] = useState<string>('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('11:00');
  const [type, setType] = useState<ServiceType>('CONFESSION');
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('');
  const [sourceDate, setSourceDate] = useState('');
  const [occasion, setOccasion] = useState<Occasion | ''>('');
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const feasts = upcomingFeasts(today, 200).filter((f) => f.name !== 'Palm Sunday' && f.name !== 'Holy Week').slice(0, 8);
  const pickFeast = (f: { name: string; date: string; endDate: string; occasion: FeastOccasion }) => {
    setFrom(f.date);
    setUntil(f.endDate !== f.date ? f.endDate : '');
    setOccasion(f.occasion);
    if (!reason) setReason(f.name);
  };
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!from) return setProblem('Choose a date.');
    if (until && until < from) return setProblem('The last date must be on or after the first date.');
    if (kind === 'REPLACED' && !serviceId) return setProblem('Choose which regular time is moving.');
    if (kind !== 'CANCELLED' && !start) return setProblem('Enter the time.');
    setSaving(true);
    try {
      await onSave({
        kind,
        service_id: kind === 'ADDED' ? null : serviceId || null,
        start_date: from,
        end_date: until || from,
        start_local: kind === 'CANCELLED' ? null : start,
        duration_min: kind === 'CANCELLED' ? null : durationBetween(start, end),
        service_type: kind === 'ADDED' ? type : null,
        language: null,
        reason: reason.trim() || null,
        source_url: source.trim() || null,
        source_type: source.trim() ? 'bulletin' : 'manual',
        source_date: sourceDate || null,
        last_verified_at: new Date().toISOString(),
        occasion: occasion || null,
      });
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit}>
      <h3>Add a schedule change</h3>
      <div className="row">
        {KINDS.map((k) => (
          <label key={k.value} className="check">
            <input type="radio" checked={kind === k.value} onChange={() => setKind(k.value)} />
            {k.label}
          </label>
        ))}
      </div>
      <p className="muted small" style={{ margin: 0 }}>{KINDS.find((k) => k.value === kind)!.help}</p>

      {kind !== 'ADDED' && (
        <label className="field">
          {kind === 'CANCELLED' ? 'What is cancelled' : 'Which regular time'}
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {kind === 'CANCELLED' && <option value="">Everything at this parish</option>}
            {kind === 'REPLACED' && <option value="">Choose…</option>}
            {live.map((s) => (
              <option key={s.id} value={s.id}>{describeService(s)}</option>
            ))}
          </select>
        </label>
      )}

      {kind === 'ADDED' && (
        <label className="field">
          What
          <select value={type} onChange={(e) => setType(e.target.value as ServiceType)}>
            {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_LABELS[t]}</option>)}
          </select>
        </label>
      )}

      <div className="stack" style={{ gap: 4 }}>
        <span className="small muted">Quick dates:</span>
        <div className="row" style={{ gap: 6 }}>
          {feasts.map((f) => (
            <button key={f.id} type="button" className="quiet" onClick={() => pickFeast(f)}>
              {f.name} ({f.date.slice(5).replace('-', '/')})
            </button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label className="field">Date <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <label className="field">Until <span className="hint">Optional, for several days</span><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label>
      </div>

      {kind !== 'CANCELLED' && (
        <div className="grid2">
          <label className="field">{kind === 'REPLACED' ? 'New start time' : 'Starts'}
            <input type="time" value={start} onChange={(e) => { const d = durationBetween(start, end); setStart(e.target.value); if (e.target.value) setEnd(endTime(e.target.value, d)); }} />
          </label>
          <label className="field">Ends <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
      )}

      <label className="field">
        Reason shown to people
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'CANCELLED' ? 'Christmas: regular schedule suspended' : kind === 'REPLACED' ? `Mass begins at ${formatTime(start || '10:00')} today` : 'Good Friday confessions'} />
      </label>
      <div className="grid2">
        <label className="field">
          Occasion <span className="hint">Optional; used for the Holy Days view</span>
          <select value={occasion} onChange={(e) => setOccasion(e.target.value as Occasion | '')}>
            <option value="">None</option>
            {Object.entries(OCCASION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          Date on the source <span className="hint">e.g. the bulletin’s Sunday</span>
          <input type="date" value={sourceDate} onChange={(e) => setSourceDate(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Where this came from <input type="url" value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://… bulletin" />
      </label>

      {problem ? <div className="banner error" role="alert">{problem}</div> : null}
      <div className="row">
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save change'}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
