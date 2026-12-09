import type { AccountStatus } from './auth-context';
import type { LiturgicalForm, Occasion, ParishRole, ReportRow, Rite, SourceKind, SourceType } from './db';

export const RITE_LABELS: Record<Rite, string> = {
  ROMAN: 'Roman (Latin)', BYZANTINE: 'Byzantine', MARONITE: 'Maronite', CHALDEAN: 'Chaldean',
  SYRO_MALABAR: 'Syro-Malabar', SYRO_MALANKARA: 'Syro-Malankara', ARMENIAN: 'Armenian', COPTIC: 'Coptic', OTHER: 'Other',
};
export const FORM_LABELS: Record<LiturgicalForm, string> = {
  ORDINARY: 'Ordinary Form', EXTRAORDINARY: 'Traditional Latin Mass',
};
export const SOURCE_LABELS: Record<SourceType, string> = {
  bulletin: 'Parish bulletin', website: 'Parish website', parish_dashboard: 'Parish staff',
  user_report: 'User report', manual: 'Other / phone call', diocesan_directory: 'Diocesan directory',
};
export const OCCASION_LABELS: Record<Occasion, string> = {
  HOLY_WEEK: 'Holy Week', TRIDUUM: 'Easter Triduum', EASTER: 'Easter', CHRISTMAS: 'Christmas',
  HOLY_DAY: 'Holy day', ASH_WEDNESDAY: 'Ash Wednesday', SUMMER: 'Summer', OTHER: 'Other',
};


export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  bulletin_pdf: 'Weekly bulletin (PDF)',
  bulletin_listing: 'Bulletins page',
  website_schedule: 'Schedule page',
  website: 'Parish website',
  diocesan_directory: 'Diocesan directory',
  social: 'Social media',
};

export const REPORT_KIND_LABELS: Record<ReportRow['kind'], string> = {
  wrong_time: 'A time is wrong',
  missing_time: 'A time is missing',
  cancelled: 'Something was cancelled',
  closed: 'Parish closed or moved',
  other: 'Something else',
};

/** Weekly link check results, as shown next to each source. Tone picks the pill colour. */
export const HEALTH_LABELS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  unchecked: { label: 'Not checked yet', tone: 'muted' },
  ok: { label: 'Link OK', tone: 'ok' },
  fixed: { label: 'Fixed automatically', tone: 'ok' },
  broken: { label: 'Broken', tone: 'bad' },
  moved: { label: 'Moved to another site', tone: 'warn' },
  not_parish: { label: 'No longer about this parish', tone: 'warn' },
  stale: { label: 'No recent bulletin', tone: 'warn' },
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, { label: string; tone: string }> = {
  pending_email_verification: { label: 'Email not confirmed', tone: '' },
  pending_review: { label: 'Waiting for review', tone: 'warn' },
  invited: { label: 'Invited', tone: 'accent' },
  active: { label: 'Active', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  deactivated: { label: 'Deactivated', tone: '' },
  none: { label: 'No account', tone: '' },
};

export const PARISH_ROLE_LABELS: Record<ParishRole, string> = {
  pastor: 'Pastor',
  parish_secretary: 'Parish secretary',
  office_staff: 'Office staff',
  volunteer: 'Volunteer',
  other: 'Other',
};

/** Languages offered first in the forms (codes as in the app's language names). */
export const COMMON_LANGUAGES = ['en', 'fr', 'pl', 'pt', 'it', 'es', 'tl', 'ko', 'zh', 'yue', 'vi', 'ta', 'ml', 'uk', 'hr', 'hu', 'sk', 'lt', 'ar', 'la'];
