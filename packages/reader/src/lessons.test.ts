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

  it('French hours with no minutes ("à 16 h", "11h"), and a wrapped rosary sentence is not a Mass', () => {
    expect(keys(['Messe dominicale', 'Samedi à 16 h et dimanche à 11 h', 'Chapelet avant la messe du samedi à 15 h 30 et la', 'messe du dimanche à 10 h 30.']))
      .toEqual(['MASS SA 16:00', 'MASS SU 11:00']);
  });

  it('two services on one line each keep their own time', () => {
    expect(keys(['Horaire', 'Mercredi Adoration à 18 h 30 Messe à 19 h'])).toEqual(['ADORATION WE 18:30', 'MASS WE 19:00']);
    expect(keys(['Weekday', 'Friday: Holy Hour 6:00 pm, Mass 7:00 pm'])).toEqual(['ADORATION FR 18:00', 'MASS FR 19:00']);
  });

  it('music notes describe a Mass ("Cantor & Organ", "Family Mass with Youth Choir"), and "(no Mass Tuesdays)" drops Tuesday', () => {
    expect(keys(['MASS TIMES', 'Sunday Liturgy', 'Saturday (Vigil) 4:30 pm', 'Family Mass with Youth Choir', 'Sunday  9:00 am  Cantor & Organ', '11:00 am  Choir & Organ', 'Daily Mass', 'Monday-Friday 8:00 am (no Mass Tuesdays)']))
      .toEqual(['MASS FR 08:00', 'MASS MO 08:00', 'MASS SA 16:30', 'MASS SU 09:00', 'MASS SU 11:00', 'MASS TH 08:00', 'MASS WE 08:00']);
    expect(keys(['Mass Times', 'Choir rehearsal', 'Thursday 7:30 pm'])).toEqual([]);
  });

  it('"Sunday Masses: Sat Vigil 5 PM, 9 AM & 11 AM" opens the list, and "Confessions:" starts a new one', () => {
    expect(keys(['Sunday Masses: Sat Vigil 5 PM, 9 AM & 11 AM', 'Mon/Wed/Fri 12:10 PM', 'Tues/Thurs: 8 AM', 'Confessions: Before every Weekday Mass except', 'Thursday’s & Sat: 4:00-4:40 PM']))
      .toEqual(['CONFESSION SA 16:00', 'MASS FR 12:10', 'MASS MO 12:10', 'MASS SA 17:00', 'MASS SU 09:00', 'MASS SU 11:00', 'MASS TH 08:00', 'MASS TU 08:00', 'MASS WE 12:10']);
  });

  it('a note in brackets that wraps onto the next line marks only its own time as monthly', () => {
    expect(keys(['SUNDAY MASSES:', 'Sunday:  1:00 p.m. (English)', '2:30 p.m. (Filipino-Tagalog,', 'only 3rd Sunday of the Month)', '4:00 p.m. (English)']))
      .toEqual(['MASS SU 13:00', 'MASS SU 16:00']);
  });

  it('a church named after the time, in a bulletin shared by three churches', () => {
    const lines = ['Sunday Masses: Saturday 5:00 p.m. St. John’s Church', 'Sunday 9:00 a.m. St. Louis Church', 'Sunday 10:30 a.m. St. Mary’s Church'];
    expect(keys(lines, { parishName: 'St. Mary’s Parish', city: 'Victoria Harbour' })).toEqual(['MASS SU 10:30']);
    expect(keys(lines, { parishName: 'St. Louis Mission, Mount St. Louis', city: 'Oro-Medonte' })).toEqual(['MASS SU 09:00']);
  });

  it('a time in brackets with its own day, Masses by request, and Italian headings', () => {
    expect(keys(['Weekday Masses: Morning: English: 8:00 a.m. Mon, Wed & Friday', '(9:00 a.m. on Saturday)', 'Memorial Masses: Tuesday & Wednesday at 7 pm (by request)']))
      .toEqual(['MASS FR 08:00', 'MASS MO 08:00', 'MASS SA 09:00', 'MASS WE 08:00']);
    expect(keys(['Messe Domenicali: in Italiano – 10:30 a.m.'])).toEqual(['MASS SU 10:30']);
  });

  it('"and on request" adds to the times; "St." is not the end of a sentence; "(except Wed.)" is not the day', () => {
    expect(keys(['Sacrament of Reconciliation: Fridays: 12:45 pm-1:15 pm, Saturdays: 4:00 to 4:45 pm and on request'])).toEqual(['CONFESSION FR 12:45', 'CONFESSION SA 16:00']);
    expect(keys(['Weekday Masses', 'Tuesday:  7:30 p.m. St. Anthony’s Novena - English'])).toEqual([]);
    expect(keys(['WEEKDAY MASSES: 12:10 p.m. (except Wed.)'])).toEqual(['MASS FR 12:10', 'MASS MO 12:10', 'MASS TH 12:10', 'MASS TU 12:10']);
    expect(keys(['Messe Feriali: Mattina: Inglese: 8:00 a.m. Lunedi, Mercoledi', 'e Venerdi (9:00 a.m. Sabato)'])).toEqual(['MASS MO 08:00', 'MASS SA 09:00', 'MASS WE 08:00']);
  });

  it('Portuguese: "Missa Dominical", day lists joined with "e", words like "em" and "às"', () => {
    expect(keys(['MISSA DOMINICAL', 'Sábado:  6:00 pm Bilíngue (Inglês e Português).', 'Domingo: 10:30 am em Inglês.', '9:00 am e 12:00 pm em Português.',
      'MISSA SEMANAL EM PORTUGUES', 'Segunda, Quinta e Sexta-feira às 9:00 am.', 'Terça e Quarta-feira às 6:00 pm.']))
      .toEqual(['MASS FR 09:00', 'MASS MO 09:00', 'MASS SA 18:00', 'MASS SU 09:00', 'MASS SU 10:30', 'MASS SU 12:00', 'MASS TH 09:00', 'MASS TU 18:00', 'MASS WE 18:00']);
  });

  it('day names stacked over one time in a grid (read from a picture)', () => {
    expect(keys(['MASS TIMES', 'Tuesday', 'Wednesday', '7:00 PM', 'Thursday', 'Friday', '9:00 AM', 'Saturday', '5:00 PM']))
      .toEqual(['MASS FR 09:00', 'MASS SA 17:00', 'MASS TH 09:00', 'MASS TU 19:00', 'MASS WE 19:00']);
    // The same grid with its heading read later (it sat higher up on the page).
    expect(keys(['PARISH OFFICE HOURS', 'Monday to Saturday', '9:30 AM - 5:00 PM', 'Tuesday', 'Wednesday', '7:00 PM', 'MASS TIMES', 'Thursday', 'Friday', '9:00 AM']))
      .toEqual(['MASS FR 09:00', 'MASS TH 09:00', 'MASS TU 19:00', 'MASS WE 19:00']);
  });
});
