import { describe, expect, it } from 'vitest';
import { linkMassNote, linkUntimedText, type MassForLinking } from './linked-times';

const mass = (key: string, rrule: string, startLocal: string): MassForLinking => ({ key, rrule, startLocal });

// St. Michael's Cathedral
const cathedral = [
  mass('d730', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '07:30'),
  mass('d1210', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '12:10'),
  mass('d1730', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '17:30'),
  mass('su10', 'FREQ=WEEKLY;BYDAY=SU', '10:00'),
];

describe('linkUntimedText', () => {
  it('links "following the 12:10 PM Mass" to that Mass, on the days named', () => {
    expect(linkUntimedText('ADORATION', 'Monday to Friday, following the 12:10 PM Mass', cathedral)).toEqual([
      {
        type: 'ADORATION', relation: 'after', massKey: 'd1210', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
        offsetMin: null, endLocal: null, text: 'Monday to Friday, following the 12:10 PM Mass',
      },
    ]);
  });

  it('links "30 minutes before each Mass" to every Mass', () => {
    const links = linkUntimedText('CONFESSION', 'Confessions 30 minutes before each Mass.', cathedral);
    expect(links.map((l) => [l.massKey, l.relation, l.offsetMin])).toEqual([
      ['d730', 'before', 30], ['d1210', 'before', 30], ['d1730', 'before', 30], ['su10', 'before', 30],
    ]);
  });

  it('links "Monday to Friday, before Mass" to each weekday Mass, Mon–Fri only', () => {
    const links = linkUntimedText('CONFESSION', 'Monday to Friday, before Mass', cathedral);
    expect(links.map((l) => [l.massKey, l.rrule, l.offsetMin])).toEqual([
      ['d730', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', null],
      ['d1210', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', null],
      ['d1730', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', null],
    ]);
  });

  it('leaves vague or dayless wording as text', () => {
    expect(linkUntimedText('CONFESSION', 'Eucharistic Adoration at 6pm. Confession during Eucharistic Adoration.', cathedral)).toEqual([]);
    expect(linkUntimedText('CONFESSION', 'Confession 3:45pm-4:15pm', cathedral)).toEqual([]);
    expect(linkUntimedText('ADORATION', 'following the 9:00 AM Mass', cathedral)).toEqual([]); // no such Mass
  });
});

describe('linkMassNote', () => {
  const fri9 = mass('fr9', 'FREQ=WEEKLY;BYDAY=FR', '09:00');

  it('reads adoration after this Mass, with a stated end', () => {
    expect(linkMassNote(fri9, 'Eucharistic Adoration after this Mass, and concludes with Benediction at 10:30 am.')).toEqual([
      expect.objectContaining({ type: 'ADORATION', relation: 'after', rrule: 'FREQ=WEEKLY;BYDAY=FR', endLocal: '10:30' }),
    ]);
  });

  it('reads "First Saturday, after Mass, Adoration … until 4 pm" as monthly', () => {
    expect(linkMassNote(mass('sa9', 'FREQ=WEEKLY;BYDAY=SA', '09:00'), 'First Saturday, after Mass, Adoration of the Blessed Sacrament until 4 pm.')).toEqual([
      expect.objectContaining({ type: 'ADORATION', rrule: 'FREQ=MONTHLY;BYDAY=1SA', endLocal: '16:00' }),
    ]);
    expect(linkMassNote(mass('fr830', 'FREQ=WEEKLY;BYDAY=FR', '08:30'), 'First Friday of the month, Adoration/Benediction following the Mass.')).toEqual([
      expect.objectContaining({ type: 'ADORATION', rrule: 'FREQ=MONTHLY;BYDAY=1FR' }),
    ]);
  });

  it('understands "till 12 noon"', () => {
    expect(linkMassNote(mass('fr8', 'FREQ=WEEKLY;BYDAY=FR', '08:00'), 'Followed by Adoration till 12 noon on First Fridays.')).toEqual([
      expect.objectContaining({ type: 'ADORATION', rrule: 'FREQ=MONTHLY;BYDAY=1FR', endLocal: '12:00' }),
    ]);
  });

  it('reads "Followed by the Rosary" and ignores "Doors open … before Mass"', () => {
    expect(linkMassNote(mass('sa9', 'FREQ=WEEKLY;BYDAY=SA', '09:00'), 'Doors open 30 minutes before Mass. Followed by the Rosary.')).toEqual([
      expect.objectContaining({ type: 'ROSARY', relation: 'after', text: 'Followed by the Rosary.' }),
    ]);
    expect(linkMassNote(fri9, 'Doors open 30 minutes before Mass.')).toEqual([]);
    expect(linkMassNote(fri9, 'Novena following the Mass: Sacred Heart of Jesus')).toEqual([]);
  });

  it('reads "Holy Hour before the Mass at 6 pm" as an hour before a 7 pm Mass', () => {
    expect(linkMassNote(mass('fr19', 'FREQ=WEEKLY;BYDAY=FR', '19:00'), 'This is a Tridentine, Extraordinary Form Mass. Holy Hour before the Mass at 6 pm.')).toEqual([
      expect.objectContaining({ type: 'ADORATION', relation: 'before', offsetMin: 60 }),
    ]);
  });
});
