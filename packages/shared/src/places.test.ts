import { describe, expect, it } from 'vitest';
import { looksLikePostal, lookupPostal, parsePostal, searchPlaces } from './places.js';

describe('postal codes', () => {
  it('parses full codes and FSAs in any common format', () => {
    expect(parsePostal('m5b1x5')).toEqual({ fsa: 'M5B', full: 'M5B 1X5' });
    expect(parsePostal(' M5B-1X5 ')).toEqual({ fsa: 'M5B', full: 'M5B 1X5' });
    expect(parsePostal('M5B')).toEqual({ fsa: 'M5B', full: null });
  });

  it('rejects letters Canada Post never uses', () => {
    expect(parsePostal('W5B 1X5')).toBeNull(); // W never starts a code
    expect(parsePostal('M5D 1X5')).toBeNull(); // D not used
    expect(parsePostal('Main St')).toBeNull();
  });

  it('flags almost-postal-codes so the app can say so', () => {
    expect(looksLikePostal('M5B 1X')).toBe(true);
    expect(looksLikePostal('M5B 1X5')).toBe(false);
    expect(looksLikePostal('Danforth')).toBe(false);
  });

  it('places a downtown postal code near the Cathedral', () => {
    const p = lookupPostal('M5B 1X5')!;
    expect(p.label).toBe('M5B 1X5');
    // St. Michael's Cathedral is at 43.6550, -79.3771.
    expect(Math.abs(p.lat - 43.655)).toBeLessThan(0.01);
    expect(Math.abs(p.lng - -79.3771)).toBeLessThan(0.01);
  });

  it('returns null for unknown areas', () => {
    expect(lookupPostal('M0A')).toBeNull();
  });
});

describe('place names', () => {
  it('finds a neighbourhood inside an area name', () => {
    const [first] = searchPlaces('Riverdale');
    expect(first!.label).toBe('Riverdale, East Toronto');
    expect(first!.fsas).toContain('M4K');
  });

  it('merges a whole city into one result at its centre', () => {
    const [first] = searchPlaces('mississauga');
    expect(first!.label).toBe('Mississauga');
    expect(first!.fsas.length).toBeGreaterThan(10);
    expect(first!.lat).toBeGreaterThan(43.5);
    expect(first!.lat).toBeLessThan(43.7);
  });

  it('matches prefixes, ignoring case and accents', () => {
    expect(searchPlaces('scarb')[0]!.label).toBe('Scarborough');
    expect(searchPlaces('ETOBICOKE')[0]!.label).toBe('Etobicoke');
  });

  it('breaks ties by closeness to a reference point', () => {
    const toronto = { lat: 43.7, lng: -79.4 };
    expect(searchPlaces('River', { near: toronto })[0]!.label).toBe('Riverdale, East Toronto');
  });

  it('prefers Ontario', () => {
    expect(searchPlaces('Richmond', { preferProvince: 'ON' })[0]!.province).toBe('ON');
  });

  it('ignores very short queries and nonsense', () => {
    expect(searchPlaces('to')).toEqual([]);
    expect(searchPlaces('zzzzqx')).toEqual([]);
  });
});
