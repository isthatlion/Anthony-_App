import { useState } from 'react';

export interface ParishOption {
  id: string;
  name: string;
  city: string;
}

/** Choose one or more parishes by typing part of the name or city. */
export function ParishPicker({ parishes, value, onChange, label = 'Parishes' }: { parishes: ParishOption[]; value: string[]; onChange: (ids: string[]) => void; label?: string }) {
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const matches = term
    ? parishes.filter((p) => !value.includes(p.id) && `${p.name} ${p.city}`.toLowerCase().includes(term)).slice(0, 8)
    : [];
  const byId = new Map(parishes.map((p) => [p.id, p]));
  return (
    <div className="stack">
      <span className="small" style={{ fontWeight: 600 }}>{label}</span>
      <div className="row" style={{ gap: 6 }}>
        {value.length === 0 && <span className="small muted">None chosen yet.</span>}
        {value.map((id) => (
          <span key={id} className="pill accent">
            {byId.get(id)?.name}, {byId.get(id)?.city}{' '}
            <button type="button" className="quiet" style={{ padding: '0 4px' }} aria-label={`Remove ${byId.get(id)?.name}`}
              onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
          </span>
        ))}
      </div>
      <input type="search" placeholder="Type a parish name or city to add it" value={q} onChange={(e) => setQ(e.target.value)} />
      {matches.map((p) => (
        <button key={p.id} type="button" className="quiet" style={{ justifySelf: 'start' }} onClick={() => { onChange([...value, p.id]); setQ(''); }}>
          + {p.name}, {p.city}
        </button>
      ))}
    </div>
  );
}
