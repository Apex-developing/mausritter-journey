import { describe, expect, it } from 'vitest';
import { instantiatePregen } from '../data/pregens';
import {
  bankFee,
  canLevelUp,
  depositItem,
  depositPips,
  gritFor,
  levelUp,
  purseOverflows,
  purseSlots,
  putInGrit,
  swapAttributes,
  withdrawItem,
  withdrawPips,
  xpForLevel,
} from './advance';
import { addItem, isEncumbered } from './mouseOps';
import { createRng } from './rng';

const leader = () => instantiatePregen('leader').mouse;

describe('рівні', () => {
  it('таблиця ПД і витримки (с. 11)', () => {
    expect([1, 2, 3, 4, 5, 6].map(xpForLevel)).toEqual([0, 1000, 3000, 6000, 11000, 16000]);
    expect([1, 2, 3, 4, 5].map(gritFor)).toEqual([0, 1, 2, 2, 3]);
  });

  it('підвищення: атрибут росте лише якщо к20 більше, ПЗ ніколи не падають', () => {
    for (let i = 0; i < 200; i++) {
      const m = { ...leader(), xp: 1000 };
      expect(canLevelUp(m)).toBe(true);
      const { mouse, report } = levelUp(createRng(`lvl${i}`), m);
      expect(mouse.level).toBe(2);
      for (const r of report.attrRolls) {
        expect(mouse[r.key].max).toBe(m[r.key].max + (r.roll > m[r.key].max ? 1 : 0));
      }
      expect(mouse.hp.max).toBeGreaterThan(m.hp.max);
      expect(mouse.hp.max).toBe(report.hpRoll > m.hp.max ? report.hpRoll : m.hp.max + 1);
    }
  });
});

describe('гаманець і банк', () => {
  it('перші 250 зерняток у кишенях', () => {
    expect([0, 250, 251, 500, 501].map(purseSlots)).toEqual([0, 0, 1, 1, 2]);
  });

  it('великий гаманець без вільних слотів — перевантаження', () => {
    let m = leader();
    for (let i = 0; i < 5; i++) m = addItem(m, 'gear.chalk', `c${i}`); // заповнили всі 10 клітинок
    expect(isEncumbered({ ...m, pips: 300 })).toBe(false);
    expect(purseOverflows({ ...m, pips: 300 })).toBe(true);
  });

  it('вклад і зняття зерняток з комісією 1 %', () => {
    const m = { ...leader(), pips: 300 };
    const d = depositPips(m, 300)!;
    expect(d.pips).toBe(0);
    const w = withdrawPips(d, 200)!;
    expect(w.pips).toBe(200);
    expect(w.bank.pips).toBe(300 - 200 - bankFee(200));
    expect(withdrawPips(d, 300)).toBeNull(); // не вистачає на комісію
  });

  it('предмет у банк і назад', () => {
    const m = leader();
    const sword = m.items.find((i) => i.defId === 'weapon.sword')!;
    const d = depositItem(m, sword.uid)!;
    expect(d.items.some((i) => i.uid === sword.uid)).toBe(false);
    const w = withdrawItem(d, sword.uid)!;
    expect(w.items.find((i) => i.uid === sword.uid)?.cell).not.toBeNull();
    expect(w.pips).toBe(m.pips - bankFee(20));
  });
});

describe('витримка і атрибути', () => {
  it('стан іде у витримку лише за наявності місця', () => {
    let m = addItem(leader(), 'condition.frightened', 'f');
    expect(putInGrit(m, 'f')).toBeNull(); // 1-й рівень — витримки немає
    m = { ...m, level: 2 };
    const g = putInGrit(m, 'f')!;
    expect(g.grit).toEqual(['f']);
    expect(isEncumbered(g)).toBe(false);
  });

  it('обмін атрибутів', () => {
    const m = leader();
    const s = swapAttributes(m, 'str', 'wil');
    expect(s.str).toEqual(m.wil);
    expect(s.wil).toEqual(m.str);
  });
});
