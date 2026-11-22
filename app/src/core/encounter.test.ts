import { describe, expect, it } from 'vitest';
import { getItem } from '../data/items';
import { clueRoll, exploreRoll, findRoll, forage, giftRoll, reactionRoll, treasureGrants } from './encounter';
import { createRng } from './rng';
import { rollTreasure } from './sitegen';

describe('зустрічі й знахідки', () => {
  it('реакція 2к6 за таблицею с. 21', () => {
    for (let i = 0; i < 300; i++) {
      const r = reactionRoll(createRng(`r${i}`));
      const expected = r.roll <= 2 ? 1 : r.roll <= 5 ? 2 : r.roll <= 8 ? 3 : r.roll <= 11 ? 4 : 5;
      expect(r.level).toBe(expected);
    }
  });

  it('кожен скарб с. 38 перетворюється на щось реальне', () => {
    for (let i = 0; i < 500; i++) {
      const grants = treasureGrants(createRng(`g${i}`), rollTreasure(createRng(`t${i}`)));
      expect(grants.length).toBeGreaterThan(0);
      for (const g of grants) if (g.kind === 'item') expect(() => getItem(g.defId)).not.toThrow();
    }
  });

  it('цінні й великі скарби мають цінність і займають слоти', () => {
    const [big] = treasureGrants(createRng('x'), { kind: 'large', n: 5 }); // трон: 6 слотів, 1000 з
    expect(big).toMatchObject({ kind: 'item', defId: 'treasure.big', value: 1000 });
    const [pearls] = treasureGrants(createRng('x'), { kind: 'valuable', n: 6 }); // перли: 2 слоти, 1500 з
    expect(pearls).toMatchObject({ defId: 'treasure.wide', value: 1500 });
  });

  it('дари завжди щось дають', () => {
    for (let i = 0; i < 100; i++) expect(giftRoll(createRng(`d${i}`)).grants.length).toBeGreaterThan(0);
  });

  it('пошук провізії: пайок на 1–3 витрати', () => {
    for (let i = 0; i < 100; i++) {
      const f = forage(createRng(`f${i}`));
      expect(f.uses).toBeGreaterThanOrEqual(1);
      expect(f.uses).toBeLessThanOrEqual(3);
      expect(f.grant).toMatchObject({ defId: 'food.rations', usageMarked: 3 - f.uses });
    }
  });

  it('дослідження дає всі п’ять наслідків, знахідка — не меч і не трон', () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 200; i++) kinds.add(exploreRoll(createRng(`e${i}`)).kind);
    expect(kinds.size).toBe(5);
    for (let i = 0; i < 200; i++) expect(['sword', 'large', 'spell']).not.toContain(findRoll(createRng(`f${i}`)).kind);
  });
});

describe('зачіпки замість порожнього «спокійно»', () => {
  it('усі чотири види трапляються, і жоден не порожній', () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 200; i++) kinds.add(clueRoll(createRng(`c${i}`)).kind);
    expect([...kinds].sort()).toEqual(['cache', 'camp', 'trail', 'traveller']);
    const explore = new Set<string>();
    for (let i = 0; i < 200; i++) explore.add(exploreRoll(createRng(`x${i}`)).kind);
    expect(explore.has('quiet' as never)).toBe(false);
  });
});
