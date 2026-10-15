import type { LiturgicalForm, Occasion, ReportRow, Rite, SourceKind, SourceType } from './db';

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
