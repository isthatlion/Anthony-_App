import type { ServiceType } from '@parish/shared/types';
import type { ServiceRow } from './db';

export type ServiceDraft = Omit<ServiceRow, 'id' | 'parish_id' | 'confidence'> & { verifiedToday: boolean };

export function emptyDraft(type: ServiceType, language: string): ServiceDraft {
  return {
    type, rrule: 'FREQ=WEEKLY;BYDAY=SU', start_local: type === 'CONFESSION' ? '15:00' : '10:00',
    duration_min: type === 'MASS' ? 60 : type === 'CONFESSION' ? 45 : 30, language, notes: null,
    is_vigil: false, by_appointment: false, valid_from: null, valid_until: null, source_url: null,
    source_snippet: null, last_verified_at: null, status: 'live', verifiedToday: true,
    source_type: 'bulletin', source_date: null, rite: null, form: null, season_id: null,
    anchor_service_id: null, anchor_relation: null, anchor_offset_min: null, end_local: null,
  };
}

export function draftFrom(s: ServiceRow): ServiceDraft {
  const { id: _id, parish_id: _p, confidence: _c, ...rest } = s;
  return { ...rest, start_local: s.start_local?.slice(0, 5) ?? null, end_local: s.end_local?.slice(0, 5) ?? null, verifiedToday: false };
}
