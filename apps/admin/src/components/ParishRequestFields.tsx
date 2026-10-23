import { useEffect, useState } from 'react';
import { supabase } from '../lib/db';
import { ParishPicker, type ParishOption } from './ParishPicker';

export interface NewParish {
  name: string;
  address: string;
  city: string;
  website: string;
  phone: string;
}

export interface ParishRequest {
  parishIds: string[];
  notListed: boolean;
  newParish: NewParish;
  message: string;
}

export const EMPTY_REQUEST: ParishRequest = {
  parishIds: [],
  notListed: false,
  newParish: { name: '', address: '', city: '', website: '', phone: '' },
  message: '',
};

/** What the database expects: chosen parish ids and, if any, a parish that isn't listed yet. */
export function requestPayload(r: ParishRequest) {
  return {
    parish_ids: r.parishIds,
    new_parish: r.notListed && r.newParish.name.trim() ? r.newParish : null,
    message: r.message.trim() || null,
  };
}

/** The problem with a request, or null when it can be sent. */
export function requestProblem(r: ParishRequest): string | null {
  if (r.notListed && !r.newParish.name.trim()) return 'Enter the name of the parish that isn’t listed.';
  if (!r.parishIds.length && !r.notListed) return 'Choose your parish, or tick “My parish isn’t listed”.';
  return null;
}

/** Listed parishes (public), for choosing. */
export function useParishOptions(): ParishOption[] {
  const [parishes, setParishes] = useState<ParishOption[]>([]);
  useEffect(() => {
    void supabase.from('parish').select('id, name, city').eq('is_active', true).order('name')
      .then(({ data }) => setParishes((data ?? []) as ParishOption[]));
  }, []);
  return parishes;
}

/** Choose parishes, or describe one we don't list yet, plus a note for the reviewers. */
export function ParishRequestFields({ value, onChange, exclude = [], messageLabel }: {
  value: ParishRequest;
  onChange: (v: ParishRequest) => void;
  exclude?: string[];
  messageLabel?: string;
}) {
  const parishes = useParishOptions().filter((p) => !exclude.includes(p.id));
  const setNew = (k: keyof NewParish, v: string) => onChange({ ...value, newParish: { ...value.newParish, [k]: v } });
  return (
    <>
      <ParishPicker parishes={parishes} value={value.parishIds} onChange={(ids) => onChange({ ...value, parishIds: ids })} label="Which parish?" />
      <label className="check">
        <input type="checkbox" checked={value.notListed} onChange={(e) => onChange({ ...value, notListed: e.target.checked })} />
        My parish isn’t listed
      </label>
      {value.notListed && (
        <div className="panel">
          <div className="grid2">
            <label className="field">Parish name <input value={value.newParish.name} onChange={(e) => setNew('name', e.target.value)} placeholder="St. Mary’s Parish" maxLength={200} /></label>
            <label className="field">City or town <input value={value.newParish.city} onChange={(e) => setNew('city', e.target.value)} maxLength={100} /></label>
          </div>
          <label className="field">Street address <input value={value.newParish.address} onChange={(e) => setNew('address', e.target.value)} maxLength={300} /></label>
          <div className="grid2">
            <label className="field"><span>Website <span className="hint">(optional)</span></span><input type="url" value={value.newParish.website} onChange={(e) => setNew('website', e.target.value)} placeholder="https://…" maxLength={300} /></label>
            <label className="field"><span>Parish phone <span className="hint">(optional)</span></span><input type="tel" value={value.newParish.phone} onChange={(e) => setNew('phone', e.target.value)} maxLength={50} /></label>
          </div>
        </div>
      )}
      <label className="field">
        <span>{messageLabel ?? 'Anything that helps us check'} <span className="hint">(optional)</span></span>
        <textarea value={value.message} onChange={(e) => onChange({ ...value, message: e.target.value })} maxLength={2000}
          placeholder="For example: I’m the parish secretary; the pastor, Fr. John, can confirm. Our office number is on the website." />
      </label>
    </>
  );
}
