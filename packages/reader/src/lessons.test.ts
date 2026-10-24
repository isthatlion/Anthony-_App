/**
 * Lessons from real bulletins, one test each (the examples are paraphrased). When the reader
 * gets a bulletin wrong and we fix it, the fix gets a test here so it stays fixed.
 */
import { describe, expect, it } from 'vitest';
import { linesFromItems } from './pdf';
import { readSchedule, weeklyKeys } from './read';

const keys = (lines: string[], opts = {}, from: 'schedule' | 'intentions' = 'schedule') =>
  [...weeklyKeys(readSchedule([lines], opts).items, from)].sort();

describe('lessons from real bulletins', () => {
  it('a bracketed day belongs to the time before it and does not carry on', () => {
    expect(keys(['Sunday Masses:', '5pm (Saturday)', '8am, 10am'])).toEqual(['MASS SA 17:00', 'MASS SU 08:00', 'MASS SU 10:00']);
  });

  it('"5 :00 pm" with a space before the colon', () => {
    expect(keys(['MASS TIMES', 'Saturday : 5 :00 pm'])).toEqual(['MASS SA 17:00']);
  });

  it('a heading on the same line as the first times opens the section', () => {
    expect(keys(['MASS SCHEDULE Wednesday 9:15am', 'Tuesday & Thursday 9:15am'])).toEqual(['MASS TH 09:15', 'MASS TU 09:15', 'MASS WE 09:15']);
  });

  it('a bulletin shared by several churches: only this parish’s times', () => {
    const lines = ['Mass Times', 'St. Ann’s Parish', 'Sunday ~ 11:00am', 'Paroisse Ste. Croix', 'Dimanche ~ 10h30', 'Vendredi ~ 9h00'];
    expect(keys(lines, { parishName: 'Ste. Croix Parish' })).toEqual(['MASS FR 09:00', 'MASS SU 10:30']);
  });

  it('a town under each time, and "in <town>" later on', () => {
    const lines = ['Weekend Masses:', 'Saturday:', '4:00pm', 'Keswick', '5:30pm', 'Sutton', 'Sunday 10:30am Mass in Keswick.'];
    expect(keys(lines, { parishName: 'Immaculate Conception Parish', city: 'Sutton West' })).toEqual(['MASS SA 17:30']);
  });

  it('"at <church>" on the line', () => {
    const lines = ['Weekday Masses', 'Tuesday 7:00 p.m. at St. Paul’s', 'Saturday 9:00 a.m. at Immaculate Conception'];
    expect(keys(lines, { parishName: 'St. Paul the Apostle Parish' })).toEqual(['MASS TU 19:00']);
  });

  it('a Bible reference is not a time, a 24-hour time is', () => {
    expect(keys(['Mass Times', 'Sunday 16h00', 'Exodus 22:20-26'])).toEqual(['MASS SU 16:00']);
  });

  it('opening hours are not Masses, but a dash between Masses in a list is a separator', () => {
    expect(keys(['Mass Times', 'Sunday 8:00am - 9:30am & 11:30am', 'Monday - Friday', '9:00 a.m. - 12:00 p.m.'])).toEqual(['MASS SU 08:00', 'MASS SU 09:30', 'MASS SU 11:30']);
  });

  it('other activities in a schedule box are left out', () => {
    expect(keys(['Weekday Masses', 'Monday 8:00 am', 'Wednesday 4:15 pm Novena to St. Joseph', 'Thursday 9:00 - 10:30 am Food Bank'])).toEqual(['MASS MO 08:00']);
  });

  it('the single day is the exception to a range on the same line', () => {
    expect(keys(['Weekday Mass', 'Monday - Wednesday: 8:15 a.m.  Wednesday: 8:30 a.m.'])).toEqual(['MASS MO 08:15', 'MASS TU 08:15', 'MASS WE 08:30']);
  });

  it('time first, days after', () => {
    expect(keys(['WEEKDAY MASS:', '8:00 a.m. Monday - Wednesday', '10:00 a.m. Saturday'])).toEqual(['MASS MO 08:00', 'MASS SA 10:00', 'MASS TU 08:00', 'MASS WE 08:00']);
  });

  it('the latest day on a line carries to the next line', () => {
    expect(keys(['Weekend Masses', 'Saturday: 5:00 p.m. Sunday: 8:00 a.m.', '9:30 a.m. & 11:30 a.m.'])).toEqual(['MASS SA 17:00', 'MASS SU 08:00', 'MASS SU 09:30', 'MASS SU 11:30']);
  });

  it('a Saturday vigil carried down to morning times means Sunday; a note in brackets is only a note', () => {
    expect(keys(['Weekend Masses', 'Saturday Vigil: 5:00 pm', '8:00 am (Mass in Portuguese the second Sunday of the month.)', '10:00 am, 12:00 pm'])).toEqual(
      ['MASS SA 17:00', 'MASS SU 08:00', 'MASS SU 10:00', 'MASS SU 12:00']);
  });

  it('a schedule without a heading: days and times on their own lines (but never certain)', () => {
    const r = readSchedule([['Saturday (Vigil)', '5:00pm', 'Sunday', '8:00am - 9:30am & 11:30am']]);
    expect([...weeklyKeys(r.items)].sort()).toEqual(['MASS SA 17:00', 'MASS SU 08:00', 'MASS SU 09:30', 'MASS SU 11:30']);
    expect(r.items.every((i) => !i.sure)).toBe(true);
  });

  it('intentions: "SAT 10 |" headers, a split "th," and church labels', () => {
    expect(keys(['MASS INTENTIONS', 'SAT 10 |', '4:30 pm Noel Fortes', 'SUN 11| Thanksgiving', '8:00 am Ann Pinto'], {}, 'intentions'))
      .toEqual(['MASS SA 16:30', 'MASS SU 08:00']);
    const shared = ['Mass Intentions', 'Sat. Oct 17', 'th, 5:00 PM', 'St. Mary’s', 'Sun. Oct 18', 'th, 9:00 AM †John Smith', 'St. Patrick'];
    expect(keys(shared, { parishName: 'St. Patrick’s Parish' }, 'intentions')).toEqual(['MASS SU 09:00']);
  });

  it('intentions in two languages with Portuguese dates', () => {
    expect(keys(['MASS INTENTIONS / INTENÇÕES DE MISSAS', 'Domingo, 18 de Outubro de 2026 - (12 PM)', 'Maria Silva'], {}, 'intentions')).toEqual(['MASS SU 12:00']);
  });

  it('an events calendar is not a list of Mass intentions', () => {
    expect(keys(['This week', 'Wed Oct 14  Knights of Columbus 7:30pm', 'Fri Oct 16 Prayer Group 7:00-9:00pm'], {}, 'intentions')).toEqual([]);
  });

  it('intentions without dates under an intentions heading: "Tue.  9:00 AM Name"', () => {
    expect(keys(['MASS INTENTIONS- Oct. 20 - Oct. 25', 'Tue.  9:00 AM Salvatore Tucci', 'Sat.  9:30 AM Memorial', '5:00 PM Pro Populo'], {}, 'intentions'))
      .toEqual(['MASS SA 09:30', 'MASS SA 17:00', 'MASS TU 09:00']);
  });

  it('only the part before "followed by" says what the time is', () => {
    expect(keys(['Weekday Mass', 'Monday to Friday: 9:00am Mass. Followed by All Day Adoration', 'Tuesday:  7:00pm Mass. Followed by the Novena'])).toEqual(
      ['MASS FR 09:00', 'MASS MO 09:00', 'MASS TH 09:00', 'MASS TU 09:00', 'MASS TU 19:00', 'MASS WE 09:00']);
  });

  it('a note in brackets does not turn a Mass into another activity', () => {
    expect(keys(['Mass Times', "Sunday: 10:00 am (children's program only at 10 am Mass)", '12:00 pm (African Catholic Community)'])).toEqual(['MASS SU 10:00', 'MASS SU 12:00']);
  });

  it('"of the month" belongs to its own day, not the whole line', () => {
    expect(keys(['MASS SCHEDULE Wednesday 9:15am', 'Tuesday & Thursday 9:15am  First Saturday of the month 9:15am', 'Prayer group: 3rd Sunday of the month at 3pm'])).toEqual(
      ['MASS TH 09:15', 'MASS TU 09:15', 'MASS WE 09:15']);
  });

  it('common typos in day names ("Satruday", "Thrusday")', () => {
    expect(keys(['Mass Times', 'Tuesday, Thrusday and Satruday - 9:00am'])).toEqual(['MASS SA 09:00', 'MASS TH 09:00', 'MASS TU 09:00']);
  });

  it('small caps and rotated pages come out as whole words on the right lines', () => {
    const item = (str: string, x: number, y: number, w: number, h = 10) => ({ str, x, y, w, h });
    expect(linesFromItems([item('S', 0, 100, 7, 12), item(' ', 7, 100, 0), item('UNDAY', 7, 100, 30, 9), item('Saturday: 5:00 pm', 0, 85, 80)]))
      .toEqual(['SUNDAY', 'Saturday: 5:00 pm']);
  });
});
