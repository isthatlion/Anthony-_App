/**
 * One standard symbol for each group type, shown on the app's Groups tiles and group pages when a
 * group has no logo of its own. Organizers can't choose another; they can upload a logo instead.
 *
 * Drawn on a 24×24 grid as outlines (stroke 1.7, round ends and joins), the same weight as the
 * app's other line icons. Each symbol is a list of path `d` strings; a path in `filled` is solid.
 */
import type { ActivityKind } from './community';

export interface GroupSymbol {
  /** What it shows, for designers. */
  label: string;
  paths: string[];
  /** Paths drawn solid (fill, no stroke). */
  filled?: string[];
}

export const SYMBOL_STROKE = 1.7;

export const GROUP_SYMBOLS: Record<ActivityKind, GroupSymbol> = {
  young_adults: {
    label: 'Two friends',
    paths: [
      'M9 5.2a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z',
      'M3.5 20c0-3.5 2.4-6 5.5-6s5.5 2.5 5.5 6',
      'M15.8 4.6a2.6 2.6 0 1 1 0 5.2',
      'M16.8 13.4c2.3.6 3.9 2.8 3.9 5.6',
    ],
  },
  youth: {
    label: 'A person with arms raised in joy',
    paths: [
      'M12 3.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Z',
      'M5.5 6.5 9.8 10h4.4l4.3-3.5',
      'M9.8 10l.4 4.6-2 6.2',
      'M14.2 10l-.4 4.6 2 6.2',
    ],
  },
  bible_study: {
    label: 'An open book giving off light (“a lamp to my feet”)',
    paths: [
      'M3 10.4c3-.8 6.1-.4 9 1.4 2.9-1.8 6-2.2 9-1.4v9.8c-3-.8-6.1-.4-9 1.4-2.9-1.8-6-2.2-9-1.4Z',
      'M12 11.8v9.8',
      'M12 2.8v3.4M7.2 4.6l1.6 2.6M16.8 4.6l-1.6 2.6',
    ],
  },
  mens: {
    label: 'A shield with a cross',
    paths: [
      'M12 3 19 5.6v5.6c0 4.6-3 8.3-7 9.8-4-1.5-7-5.2-7-9.8V5.6Z',
      'M12 7.6v9.2M8.8 10.8h6.4',
    ],
  },
  womens: {
    label: 'A lily, the flower of Mary',
    paths: [
      'M12 11.2c-1.7-2-1.7-4.9 0-7.4 1.7 2.5 1.7 5.4 0 7.4Z',
      'M12 11.2C9.4 11.5 6.9 10 5.8 7.3c2.8-.6 5.2.9 6.2 3.9Z',
      'M12 11.2c2.6.3 5.1-1.2 6.2-3.9-2.8-.6-5.2.9-6.2 3.9Z',
      'M12 11.2V21',
      'M12 17.4c-1.6-1.8-3.6-2.2-5-1.5 1.1 1.8 3 2.3 5 1.5Z',
      'M12 17.4c1.6-1.8 3.6-2.2 5-1.5-1.1 1.8-3 2.3-5 1.5Z',
    ],
  },
  families: {
    label: 'Two parents and a child under one roof',
    paths: [
      'M2.8 11 12 3.6l9.2 7.4',
      'M8 10.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8Z',
      'M16 10.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8Z',
      'M4.6 20.6c.2-2.8 1.5-4.6 3.4-4.6s3.2 1.8 3.4 4.6',
      'M12.6 20.6c.2-2.8 1.5-4.6 3.4-4.6s3.2 1.8 3.4 4.6',
    ],
    filled: ['M12 15.6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z'],
  },
  seniors: {
    label: 'A sturdy tree',
    paths: [
      'M12 3.4a4.8 4.8 0 0 0-4.5 6.5A3.8 3.8 0 0 0 9.8 16.6h4.4a3.8 3.8 0 0 0 2.3-6.7A4.8 4.8 0 0 0 12 3.4Z',
      'M12 11v10',
      'M12 14.2l-2.2-1.8M12 13l2.2-1.8',
      'M8.4 21h7.2',
    ],
  },
  prayer: {
    label: 'A lit candle',
    paths: [
      'M12 3.2c1.6 1.8 2.2 3 2.2 4.1a2.2 2.2 0 0 1-4.4 0c0-1.1.6-2.3 2.2-4.1Z',
      'M9.6 11.2h4.8v9.3H9.6Z',
      'M7.2 20.5h9.6',
    ],
  },
  music: {
    label: 'Two musical notes',
    paths: [
      'M9 17.5V6.2l11-2.2v11.3',
      'M9 9.4l11-2.2',
      'M6.5 15.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z',
      'M17.5 13a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z',
    ],
  },
  outreach: {
    label: 'An open hand offering a heart',
    paths: [
      // The heart, resting just above the palm.
      'M13.2 11.6c-2.7-1.6-4.1-3.1-4.1-4.8a2.05 2.05 0 0 1 4.1-.6 2.05 2.05 0 0 1 4.1.6c0 1.7-1.4 3.2-4.1 4.8Z',
      // The sleeve cuff.
      'M2.6 14.2h2.8v6.6H2.6Z',
      // The open hand: palm up, fingers reaching forward, thumb tucked over.
      'M5.4 15.2h2.6c1.6 0 2.6.9 4.2.9h2.2a1.3 1.3 0 0 1 0 2.6h-3.2',
      'M5.4 19.6h7.4c1.3 0 2.4-.4 3.4-1.1l3.6-2.6a1.35 1.35 0 0 0-1.6-2.2L15.4 15.6',
    ],
  },
  social: {
    label: 'Two cups raised together',
    paths: [
      'M4.4 9.4h6.4v5.2a3.2 3.2 0 0 1-6.4 0Z',
      'M4.4 11H3.6a1.6 1.6 0 0 0 0 3.2h.9',
      'M13.2 9.4h6.4v5.2a3.2 3.2 0 0 1-6.4 0Z',
      'M19.6 11h.8a1.6 1.6 0 0 1 0 3.2h-.9',
      'M12 3.2v2.6M9.4 4.4l1.2 1.5M14.6 4.4l-1.2 1.5',
      'M4.6 21h14.8',
    ],
  },
  other: {
    label: 'Anthony’s compass star',
    paths: ['M12 3.2l2.1 6.7 6.7 2.1-6.7 2.1-2.1 6.7-2.1-6.7L3.2 12l6.7-2.1Z'],
  },
};
