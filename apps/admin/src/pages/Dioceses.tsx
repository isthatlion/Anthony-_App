import { useEffect, useState } from 'react';
import { must, slugify, supabase, type Diocese } from '../lib/db';

/** Canadian zones first; any IANA zone is allowed. */
const ZONES = Intl.supportedValuesOf('timeZone').filter((z) => z.startsWith('America/'));

export function Dioceses() {
  const [list, setList] = useState<(Diocese & { parish: { count: number }[] })[]>([]);
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('America/Toronto');
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  const fetchList = async () =>
    must(await supabase.from('diocese').select('*, parish(count)').order('name')) as (Diocese & { parish: { count: number }[] })[];
  const load = async () => setList(await fetchList());

  useEffect(() => {
    let live = true;
    fetchList()
      .then((l) => live && setList(l))
      .catch((e: Error) => live && setMessage({ text: e.message, tone: 'error' }));
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <h1>Dioceses</h1>
      <div className="card">
        <table>
          <thead><tr><th>Diocese</th><th>Time zone</th><th>Parishes</th></tr></thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.id}>
                <td><strong>{d.name}</strong>{d.directory_url && <div className="small"><a href={d.directory_url} target="_blank" rel="noreferrer">Parish directory</a></div>}</td>
                <td>{d.timezone}</td>
                <td>{d.parish[0]?.count ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            must(await supabase.from('diocese').insert({ name: name.trim(), slug: slugify(name), timezone, directory_url: url.trim() || null }));
            setName('');
            setUrl('');
            setMessage({ text: 'Diocese added. You can now add its parishes.', tone: 'ok' });
            await load();
          } catch (err) {
            setMessage({ text: (err as Error).message, tone: 'error' });
          }
        }}
      >
        <h2>Add a diocese</h2>
        <p className="muted small" style={{ margin: 0 }}>Add the diocese first, then its parishes. Parishes in any city or town can be added; the app finds whatever is near the user.</p>
        <div className="grid2">
          <label className="field">Name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Diocese of Hamilton" required /></label>
          <label className="field">Time zone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {ZONES.map((z) => <option key={z}>{z}</option>)}
            </select>
          </label>
        </div>
        <label className="field">Diocese parish directory <span className="hint">Optional link, for whoever enters the data</span>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        </label>
        {message && <div className={`banner ${message.tone}`}>{message.text}</div>}
        <div className="row"><button type="submit">Add diocese</button></div>
      </form>
    </>
  );
}
