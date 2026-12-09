import { describe, expect, it } from 'vitest';
import { ocrLines, type OcrPiece } from './ocr-layout';

const piece = (text: string, left: number, top: number, right: number, h = 20): OcrPiece => ({ text, left, top, right, bottom: top + h, confidence: 0.9 });

describe('reading order of a scanned page', () => {
  it('reads two columns one after the other, under a heading across the page', () => {
    const lines = ocrLines([
      piece('ST. HELEN’S PARISH BULLETIN', 100, 10, 900, 30),
      piece('Mass Times', 50, 100, 300), piece('Pastor’s message about the', 550, 100, 950),
      piece('Saturday 5:00 pm', 50, 125, 330), piece('feast and the coming week', 550, 125, 950),
      piece('Sunday 9:00 am', 50, 150, 310), piece('and the parish picnic', 550, 150, 950),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['ST. HELEN’S PARISH BULLETIN', 'Mass Times', 'Saturday 5:00 pm', 'Sunday 9:00 am',
      'Pastor’s message about the', 'feast and the coming week', 'and the parish picnic']);
  });

  it('keeps a table row together ("Sunday ……… 9:00 am")', () => {
    const lines = ocrLines([
      piece('MASS SCHEDULE', 50, 10, 400),
      piece('Saturday', 50, 50, 160), piece('5:00 pm', 400, 50, 500),
      piece('Sunday', 50, 75, 140), piece('9:00 am, 11:00 am', 400, 75, 620),
      piece('Weekdays', 50, 100, 170), piece('8:00 am', 400, 100, 500),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['MASS SCHEDULE', 'Saturday  5:00 pm', 'Sunday  9:00 am, 11:00 am', 'Weekdays  8:00 am']);
  });

  it('justified columns a third of a line apart, under the parish name', () => {
    const lines = ocrLines([
      piece('ST. HELEN’S PARISH', 300, 10, 700, 30),
      piece('MISSA DOMINICAL', 60, 60, 300), piece('WEEKEND MASSES', 508, 60, 760),
      piece('Domingo: 10:30 am em Inglês e mais', 60, 85, 500), piece('Sunday: 10:30 am English and more', 507, 85, 950),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['ST. HELEN’S PARISH', 'MISSA DOMINICAL', 'Domingo: 10:30 am em Inglês e mais', 'WEEKEND MASSES', 'Sunday: 10:30 am English and more']);
  });

  it('a heading centred over a grid of days is read first, and a schedule beside a story is not a table', () => {
    expect(ocrLines([
      piece('MASS TIMES', 610, 351, 732, 13),
      piece('Tuesday', 448, 377, 506, 10), piece('Wednesday', 440, 387, 520, 11), piece('7:00 PM', 448, 409, 509, 11),
      piece('Thursday', 568, 377, 632, 10), piece('Friday', 575, 387, 624, 11), piece('9:00 AM', 568, 409, 632, 11),
      piece('Saturday', 688, 383, 752, 11), piece('5:00 PM', 687, 404, 752, 11),
    ]).map((l) => l.text)).toEqual(['MASS TIMES', 'Tuesday', 'Wednesday', '7:00 PM', 'Thursday', 'Friday', '9:00 AM', 'Saturday', '5:00 PM']);
    expect(ocrLines([
      piece('Sundays - 12:30 pm', 50, 100, 250), piece('He spoke for justice and equality and championed the rights of the', 400, 100, 1000),
      piece('Tuesdays - 07:00 pm', 50, 125, 250), piece('people irrespective of religion or race, and he served them all.', 400, 125, 1000),
    ]).map((l) => l.text)).toEqual(['Sundays - 12:30 pm', 'Tuesdays - 07:00 pm', 'He spoke for justice and equality and championed the rights of the', 'people irrespective of religion or race, and he served them all.']);
  });
});
