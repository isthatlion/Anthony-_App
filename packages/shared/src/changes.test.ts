import { describe, expect, it } from 'vitest';
import { describeChange, diffSnapshots, takeSnapshot, type SnapshotInput } from './changes';

const svc = (over: Partial<SnapshotInput['services'][number]>): SnapshotInput['services'][number] => ({
  type: 'CONFESSION', rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '16:00', durationMin: 45, language: 'en',
  notes: null, isVigil: false, byAppointment: false, ...over,
});

const base: SnapshotInput = {
  services: [svc({}), svc({ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '10:00', durationMin: 60 })],
  exceptions: [],
  seasons: [],
};

const today = '2026-10-16';
const snap = (input: SnapshotInput, day = today) => takeSnapshot(input, day, `${day}T12:00:00Z`);

describe('what changed', () => {
  it('reports nothing when nothing changed', () => {
    expect(diffSnapshots(snap(base), snap(base), today)).toEqual([]);
  });

  it('describes a moved time as a change, not a removal plus an addition', () => {
    const after = { ...base, services: [svc({ startLocal: '15:30', durationMin: 75 }), base.services[1]!] };
    const changes = diffSnapshots(snap(base), snap(after), today);
    expect(changes.map(describeChange)).toEqual(['Confession · Saturday: was 4:00–4:45 PM, now 3:30–4:45 PM']);
  });

  it('reports new and removed regular times', () => {
    const after = { ...base, services: [base.services[1]!, svc({ type: 'ADORATION', rrule: 'FREQ=WEEKLY;BYDAY=FR', startLocal: '19:00', durationMin: 60 })] };
    expect(diffSnapshots(snap(base), snap(after), today).map(describeChange)).toEqual([
      'New: Adoration · Friday: 7:00–8:00 PM',
      'No longer listed: Confession · Saturday (4:00–4:45 PM)',
    ]);
  });

  it('reports a newly announced one-off change', () => {
    const after: SnapshotInput = {
      ...base,
      exceptions: [{ kind: 'CANCELLED', startDate: '2026-10-24', endDate: '2026-10-24', startLocal: null, serviceType: 'CONFESSION', reason: 'No confessions this Saturday' }],
    };
    expect(diffSnapshots(snap(base), snap(after), today).map(describeChange)).toEqual([
      'New: Sat, Oct 24 · Cancelled: No confessions this Saturday',
    ]);
  });

  it('does not report one-off changes that have simply passed', () => {
    const withEvent: SnapshotInput = {
      ...base,
      exceptions: [{ kind: 'ADDED', startDate: '2026-10-20', endDate: '2026-10-20', startLocal: '19:00', serviceType: 'CONFESSION', reason: 'Penance service' }],
    };
    expect(diffSnapshots(snap(withEvent), snap(base, '2026-10-25'), '2026-10-25')).toEqual([]);
  });

  it('reports a new season and when its times are announced', () => {
    const season = { id: 's1', name: 'Christmas 2026', startDate: '2026-12-24', endDate: '2027-01-01' };
    const announced: SnapshotInput = { ...base, seasons: [season] };
    const withTimes: SnapshotInput = {
      ...announced,
      services: [...base.services, svc({ type: 'MASS', rrule: 'FREQ=DAILY', startLocal: '22:00', validFrom: '2026-12-24', validUntil: '2026-12-24', seasonId: 's1' })],
    };
    expect(diffSnapshots(snap(base), snap(announced), today).map(describeChange)).toEqual(['New: Christmas 2026: Times to be announced']);
    expect(diffSnapshots(snap(announced), snap(withTimes), today).map(describeChange)).toEqual([
      'Christmas 2026: was Times to be announced, now Mass Thu, Dec 24 10:00 PM',
    ]);
  });
});
