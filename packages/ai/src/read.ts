/**
 * Reading a bulletin with Anthony's AI: every time printed in it goes through the service
 * network; for each one it calls a schedule time, the day network picks which of the days
 * written near it go with it. The result is in the same terms as the rule reader's
 * ("MASS SU 09:00"), so the two can be compared and checked against each other.
 */
import { dayFeatures, timeFeatures } from './features';
import { timesIn } from './examples';
import type { AnthonyModel, Answer } from './model';
import type { Day } from '@parish/reader/tokens';

export interface AiItem {
  service: Exclude<Answer, 'NOT'>;
  days: Day[];
  time: string;
  /** How sure the model is that this is a schedule time of this service (0–1). */
  confidence: number;
  page: number;
  line: number;
  text: string;
}

export interface AiReadOptions {
  /** Below this, a time is not taken as a schedule time. */
  threshold?: number;
}

export function readWithAi(model: AnthonyModel, pages: string[][], opts: AiReadOptions = {}): AiItem[] {
  const threshold = opts.threshold ?? model.threshold;
  const out: AiItem[] = [];
  for (const x of timesIn('', pages)) {
    const p = model.answer(timeFeatures(x));
    const [best, prob] = (Object.entries(p) as [Answer, number][]).filter(([k]) => k !== 'NOT').sort((a, b) => b[1] - a[1])[0]!;
    if (prob < threshold) continue;
    const days = x.days.filter((d) => model.day(dayFeatures(x, d)) >= 0.5);
    if (!days.length) continue;
    out.push({ service: best as AiItem['service'], days, time: x.time, confidence: prob, page: x.page, line: x.line, text: x.text });
  }
  return out;
}

/** "MASS SU 09:00" keys of what the AI read. */
export function aiKeys(items: AiItem[]): Set<string> {
  return new Set(items.flatMap((it) => it.days.map((d) => `${it.service} ${d} ${it.time}`)));
}
