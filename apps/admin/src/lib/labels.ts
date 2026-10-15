import type { LiturgicalForm, Occasion, Rite, SourceType } from './db';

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
