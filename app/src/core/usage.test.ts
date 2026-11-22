import { describe, expect, it } from 'vitest';
import { getItem } from '../data/items';
import type { ItemInstance } from './model';
import { createRng } from './rng';
import { castSpell, clearUsage, markUsage, rollCombatWear } from './usage';

const inst = (defId: string, usageMarked = 0): ItemInstance => ({
  uid: `u-${defId}`,
  defId,
  usageMarked,
  cell: { col: 2, row: 0 },
});

describe('markUsage', () => {
  it('звичайна позначка додає крапку', () => {
    const r = markUsage(inst('weapon.sword', 0), getItem('weapon.sword'));
    expect(r.item?.usageMarked).toBe(1);
    expect(r.depleted).toBe(false);
    expect(r.destroyed).toBe(false);
  });

  it('смолоскипи на третій крапці згорають (destroy)', () => {
    const r = markUsage(inst('light.torches', 2), getItem('light.torches'));
    expect(r.item).toBeNull();
    expect(r.depleted).toBe(true);
    expect(r.destroyed).toBe(true);
  });

  it('закляття на третій крапці вичерпується, але лишається (exhausted)', () => {
    const r = markUsage(inst('spell.heal', 2), getItem('spell.heal'));
    expect(r.item?.usageMarked).toBe(3);
    expect(r.depleted).toBe(true);
    expect(r.destroyed).toBe(false);
  });

  it('кілька позначок за раз не перевищують максимум', () => {
    const r = markUsage(inst('spell.fireball', 1), getItem('spell.fireball'), 3);
    expect(r.item?.usageMarked).toBe(3);
    expect(r.depleted).toBe(true);
  });

  it('ліхтарик має 6 крапок', () => {
    const r = markUsage(inst('light.flashlight', 4), getItem('light.flashlight'));
    expect(r.item?.usageMarked).toBe(5);
    expect(r.depleted).toBe(false);
  });

  it('стан без крапок не змінюється', () => {
    const it0 = inst('condition.hungry');
    const r = markUsage(it0, getItem('condition.hungry'));
    expect(r.item).toEqual(it0);
    expect(r.depleted).toBe(false);
  });

  it('не змінює вхідний предмет', () => {
    const it0 = inst('weapon.sword', 1);
    markUsage(it0, getItem('weapon.sword'));
    expect(it0.usageMarked).toBe(1);
  });
});

describe('ремонт, бій, закляття', () => {
  it('clearUsage знімає позначки, не нижче нуля', () => {
    expect(clearUsage(inst('weapon.sword', 3), 1).usageMarked).toBe(2);
    expect(clearUsage(inst('spell.heal', 3)).usageMarked).toBe(0);
  });

  it('імпровізована зброя позначається завжди, звичайна — лише на 4–6', () => {
    const rng = createRng('combat');
    for (let i = 0; i < 50; i++) {
      const [impro, sword] = rollCombatWear(rng, [
        { item: inst('weapon.improvised'), def: getItem('weapon.improvised') },
        { item: inst('weapon.sword'), def: getItem('weapon.sword') },
      ]);
      expect(impro.marked).toBe(true);
      expect(sword.marked).toBe(sword.roll! >= 4);
    }
  });

  it('закляття: позначки за 4–6, сума кубиків, шкода ВОЛ лише за шістки', () => {
    const rng = createRng('cast');
    for (let i = 0; i < 100; i++) {
      const c = castSpell(rng, inst('spell.magic-missile'), getItem('spell.magic-missile'), 3);
      expect(c.dice).toHaveLength(3);
      expect(c.marks).toBe(c.dice.filter((d) => d >= 4).length);
      expect(c.sum).toBe(c.dice.reduce((a, b) => a + b, 0));
      if (c.sixes === 0) expect(c.willDamage).toBe(0);
      else expect(c.willDamage).toBeGreaterThanOrEqual(c.sixes);
    }
  });

  it('не можна вкласти більше Могутності, ніж вільних крапок', () => {
    expect(() =>
      castSpell(createRng('x'), inst('spell.heal', 2), getItem('spell.heal'), 2),
    ).toThrow(RangeError);
  });
});
