import { describe, expect, it } from 'vitest';
import { candidatesFromRows, cityLine, guessColumns, parseCsv, parsePastedList, sameParish } from './parish-import';

describe('pasted directory text', () => {
  it('parishes separated by blank lines, with labels', () => {
    const list = parsePastedList(`St. Anne's Parish
123 Main Street
Brampton, ON L6V 1A1
Tel: (905) 555-0101   Fax: 905-555-0102
Email: office@stanne.example.ca
www.stanne.example.ca

Our Lady of Fatima Church
45 Queen St. W., Brampton, Ontario L6Y 1L9
Phone 905.555.0199`);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      name: "St. Anne's Parish", address: '123 Main Street', city: 'Brampton', province: 'ON', postalCode: 'L6V 1A1',
      phone: '905-555-0101', email: 'office@stanne.example.ca', website: 'https://www.stanne.example.ca',
    });
    expect(list[1]).toMatchObject({ name: 'Our Lady of Fatima Church', address: '45 Queen St. W.', city: 'Brampton', province: 'ON', postalCode: 'L6Y 1L9', phone: '905-555-0199' });
  });

  it('no blank lines: a new parish starts at each parish name', () => {
    const list = parsePastedList(`Paroisse Sainte-Famille
200, rue Principale
Gatineau (Québec) J8T 1A1
819-555-0100
Saint-Joseph Parish
12 Church Road
Aylmer, QC J9H 2B2`);
    expect(list.map((c) => [c.name, c.city, c.province])).toEqual([['Paroisse Sainte-Famille', 'Gatineau', 'QC'], ['Saint-Joseph Parish', 'Aylmer', 'QC']]);
  });

  it('city lines in their usual forms', () => {
    expect(cityLine('Toronto, ON  M5B 1X5')).toEqual({ city: 'Toronto', province: 'ON', postalCode: 'M5B 1X5' });
    expect(cityLine('Mississauga, Ontario l4x2g6')).toEqual({ city: 'Mississauga', province: 'ON', postalCode: 'L4X 2G6' });
    expect(cityLine('123 Main Street')).toBeNull();
  });
});

describe('spreadsheets', () => {
  it('reads CSV with quotes and guesses what each column is', () => {
    const rows = parseCsv('Parish Name,Street Address,City,Prov,Postal Code,Telephone,Web\n"St. Mary\'s, Barrie",1 A St,Barrie,Ontario,l4m 1a1,705-555-0100,stmarys.example.ca\n');
    const columns = guessColumns(rows[0]!);
    expect(columns).toEqual(['name', 'address', 'city', 'province', 'postalCode', 'phone', 'website']);
    expect(candidatesFromRows(rows, columns)[0]).toMatchObject({
      name: "St. Mary's, Barrie", address: '1 A St', city: 'Barrie', province: 'ON', postalCode: 'L4M 1A1',
      phone: '705-555-0100', website: 'https://stmarys.example.ca',
    });
  });

  it('a single full-address column, and coordinates when given', () => {
    const rows = parseCsv('Name;Address;Lat;Lon\nHoly Cross;"9 B Ave, Ottawa, ON K1A 0A1";45.4;-75.7\n');
    expect(candidatesFromRows(rows, ['name', 'fullAddress', 'lat', 'lng'])[0]).toMatchObject({
      address: '9 B Ave', city: 'Ottawa', province: 'ON', postalCode: 'K1A 0A1', lat: 45.4, lng: -75.7,
    });
  });
});

describe('already in Anthony?', () => {
  const base = { lat: null, lng: null };
  it('the same parish written differently', () => {
    expect(sameParish({ ...base, name: "St. Mary's Parish", city: 'Barrie' }, { ...base, name: 'Saint Mary Church', city: 'barrie' })).toBe(true);
  });
  it('a different parish with the same saint in another town', () => {
    expect(sameParish({ ...base, name: "St. Mary's Parish", city: 'Barrie' }, { ...base, name: "St. Mary's Parish", city: 'Collingwood' })).toBe(false);
  });
  it('the same place on the map even when the town is spelled differently', () => {
    expect(sameParish({ name: 'Holy Cross', city: 'Ottawa', lat: 45.4, lng: -75.7 }, { name: 'Holy Cross Parish', city: 'Nepean', lat: 45.402, lng: -75.701 })).toBe(true);
  });
});
