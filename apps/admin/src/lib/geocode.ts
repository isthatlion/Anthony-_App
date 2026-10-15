export interface GeocodeHit {
  lat: number;
  lng: number;
  label: string;
}

/**
 * Address → coordinates via OpenStreetMap Nominatim. Used only by admins when adding a
 * parish (a handful of lookups), which is within Nominatim's usage policy.
 */
export async function geocodeAddress(q: string): Promise<GeocodeHit[]> {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'jsonv2', limit: '5', countrycodes: 'ca' })}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Address lookup failed. Try again in a moment.');
  const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  return data.map((d) => ({ lat: Number(d.lat), lng: Number(d.lon), label: d.display_name }));
}
