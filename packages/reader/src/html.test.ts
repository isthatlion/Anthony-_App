import { describe, expect, it } from 'vitest';
import { htmlLines } from './html';
import { readSchedule, weeklyKeys } from './read';

// The shape of a parish's "Parish information" page (paraphrased).
const page = `<html><head><title>Parish Information</title><style>.x{}</style></head><body>
<nav><ul><li>Reconciliation (Confession)</li><li>Mass (Eucharist)</li><li>Eucharistic Adoration</li></ul></nav>
<main><h1>Parish Information</h1><p>728 Main Street<br>Toronto, ON</p>
<h3>Mass Schedule</h3>
<div><strong>Tuesday</strong></div><div>9:00 AM (English)</div><div>(Eucharistic Adoration at 8:00 a.m.)</div>
<div><strong>Friday</strong></div><div>9:00 AM (English)</div><div>6:45 PM (Spanish)</div>
<div><strong>Saturday</strong></div><div>9:30 AM (Spanish)</div><div>(ONLY the first Saturday of the month.)</div>
<div><strong>Saturday Vigil</strong></div><div>5:00 PM (English)</div>
<div><strong>Sunday</strong></div><div>10:00 AM (English)</div><div>12:00 PM (Spanish)</div>
<table><tr><td>Confessions</td><td>Saturday 4:00&ndash;4:45 pm</td></tr></table>
</main><footer>&copy; Archdiocese of Toronto</footer><script>var mass = '9:00';</script></body></html>`;

describe('web pages', () => {
  it('one line per block, cells side by side; menus, footers and scripts left out', () => {
    const lines = htmlLines(page);
    expect(lines).not.toContain('Mass (Eucharist)');
    expect(lines).toContain('Confessions  Saturday 4:00–4:45 pm');
    expect(lines.join(' ')).not.toMatch(/var mass|Archdiocese/);
  });

  it('a parish information page reads like a bulletin schedule', () => {
    const r = readSchedule([htmlLines(page)]);
    expect([...weeklyKeys(r.items)].sort()).toEqual([
      'ADORATION TU 08:00', 'CONFESSION SA 16:00', 'MASS FR 09:00', 'MASS FR 18:45', 'MASS SA 17:00', 'MASS SU 10:00', 'MASS SU 12:00', 'MASS TU 09:00',
    ]);
    expect(r.items.find((i) => i.start === '09:30')?.monthly).toBeTruthy();
    expect(r.items.find((i) => i.start === '18:45')?.language).toBe('es');
  });
});
