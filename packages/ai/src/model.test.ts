import { describe, expect, it } from 'vitest';
import { AnthonyModel } from './model';

describe('the neural networks', () => {
  it('learn which words make a schedule time, and survive saving', () => {
    const ex = [
      ...Array.from({ length: 40 }, (_, i) => ({ features: ['bias', 'w:mass', `n:${i % 7}`], answer: 'MASS' as const })),
      ...Array.from({ length: 40 }, (_, i) => ({ features: ['bias', 'w:bingo', `n:${i % 7}`], answer: 'NOT' as const })),
      ...Array.from({ length: 20 }, (_, i) => ({ features: ['bias', 'w:confession', `n:${i % 7}`], answer: 'CONFESSION' as const })),
    ];
    const m = new AnthonyModel(3);
    m.trainServices(ex, { epochs: 30 });
    expect(m.answer(['bias', 'w:mass', 'n:99']).MASS).toBeGreaterThan(0.8);
    expect(m.answer(['bias', 'w:bingo', 'n:99']).NOT).toBeGreaterThan(0.8);
    expect(m.answer(['bias', 'w:confession']).CONFESSION).toBeGreaterThan(0.6);

    m.trainDays([...Array(30)].flatMap(() => [{ features: ['bias', 'before:0'], yes: true }, { features: ['bias', 'absent'], yes: false }]));
    expect(m.day(['bias', 'before:0'])).toBeGreaterThan(0.8);
    expect(m.day(['bias', 'absent'])).toBeLessThan(0.2);

    const { model: back, info } = AnthonyModel.load(m.save({ trainedOn: 100 }));
    expect(info.trainedOn).toBe(100);
    expect(back.answer(['bias', 'w:mass']).MASS).toBeCloseTo(m.answer(['bias', 'w:mass']).MASS, 5);
    expect(back.day(['bias', 'before:0'])).toBeCloseTo(m.day(['bias', 'before:0']), 5);
  });

  it('gives the same model from the same examples', () => {
    const ex = [{ features: ['bias', 'a'], answer: 'MASS' as const }, { features: ['bias', 'b'], answer: 'NOT' as const }];
    const a = new AnthonyModel(1); a.trainServices(ex, { epochs: 3 });
    const b = new AnthonyModel(1); b.trainServices(ex, { epochs: 3 });
    expect(a.answer(['bias', 'a'])).toEqual(b.answer(['bias', 'a']));
  });
});
