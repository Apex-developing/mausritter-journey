import type { ItemDef } from '../data/items';
import { roll } from './dice';
import type { ItemInstance } from './model';
import type { Rng } from './rng';

/**
 * Витрата предметів (Правила, с. 8, 12).
 *
 * Більшість предметів має 3 крапки, ліхтарик — 6. Коли всі крапки позначено:
 *  - onDepleted: 'destroy'   — предмет зникає (смолоскипи, пайки, стріли);
 *  - onDepleted: 'exhausted' — лишається вичерпаним до перезарядки чи ремонту
 *                              (закляття, зброя, обладунки, ліхтар).
 */

export type UsageDef = Pick<ItemDef, 'usageMax' | 'onDepleted'>;

export interface UsageResult {
  /** Оновлений предмет або null, якщо він знищений. */
  item: ItemInstance | null;
  /** Усі крапки позначені (і для знищених, і для вичерпаних). */
  depleted: boolean;
  destroyed: boolean;
}

/**
 * Позначити `count` крапок витрати.
 *
 * Контракт (див. usage.test.ts):
 *  - не змінює вхідний `item`, повертає новий об'єкт;
 *  - кількість позначок не перевищує `def.usageMax`;
 *  - предмет без крапок (`usageMax === 0`) не змінюється і не вичерпується;
 *  - на останній крапці: 'destroy' → item = null, destroyed = true;
 *    'exhausted' → предмет лишається з usageMarked === usageMax.
 */
export function markUsage(item: ItemInstance, def: UsageDef, count = 1): UsageResult {
  // Предмети без крапок (стани, папери) не витрачаються.
  if (def.usageMax === 0 || count <= 0) return { item, depleted: false, destroyed: false };

  const usageMarked = Math.min(def.usageMax, item.usageMarked + count);
  const depleted = usageMarked >= def.usageMax;

  // Остання крапка: смолоскипи, пайки, стріли зникають; закляття й зброя чекають перезарядки чи ремонту.
  if (depleted && def.onDepleted === 'destroy') return { item: null, depleted, destroyed: true };
  return { item: { ...item, usageMarked }, depleted, destroyed: false };
}

/** Зняти позначки: ремонт (10 % вартості за крапку) або перезарядка закляття. */
export function clearUsage(item: ItemInstance, count = Infinity): ItemInstance {
  return { ...item, usageMarked: Math.max(0, item.usageMarked - count) };
}

export interface CombatWearRoll {
  uid: string;
  /** null — кидок не потрібен (імпровізована зброя: позначка завжди). */
  roll: number | null;
  marked: boolean;
  result: UsageResult;
}

/**
 * «Бій завершено» (с. 8): за кожен використаний предмет — к6, на 4–6 позначка.
 * Імпровізована й посріблена зброя — позначка завжди.
 */
export function rollCombatWear(
  rng: Rng,
  used: { item: ItemInstance; def: ItemDef }[],
): CombatWearRoll[] {
  return used.map(({ item, def }) => {
    if (def.usageRule === 'alwaysAfterCombat') {
      return { uid: item.uid, roll: null, marked: true, result: markUsage(item, def) };
    }
    const r = roll(rng, 6);
    const marked = r >= 4;
    return {
      uid: item.uid,
      roll: r,
      marked,
      result: marked ? markUsage(item, def) : { item, depleted: false, destroyed: false },
    };
  });
}

export interface CastResult {
  dice: number[];
  /** [СУМА] для тексту закляття. */
  sum: number;
  /** Скільки крапок витрати позначити: кожна 4–6. */
  marks: number;
  /** Невдале чаклування: кожна 6 — к6 шкоди по ВОЛ, потім перевірка ВОЛ (с. 12). */
  sixes: number;
  willDamage: number;
  result: UsageResult;
}

/**
 * Накласти закляття з Могутністю `power` (1..3, не більше вільних крапок).
 * Повертає кидки й оновлене закляття; перевірку ВОЛ після невдачі робить інтерфейс.
 */
export function castSpell(rng: Rng, spell: ItemInstance, def: ItemDef, power: number): CastResult {
  const free = def.usageMax - spell.usageMarked;
  if (power < 1 || power > free) throw new RangeError(`Могутність ${power}, вільних крапок ${free}`);
  const dice = Array.from({ length: power }, () => roll(rng, 6));
  const marks = dice.filter((d) => d >= 4).length;
  const sixes = dice.filter((d) => d === 6).length;
  let willDamage = 0;
  for (let i = 0; i < sixes; i++) willDamage += roll(rng, 6);
  return {
    dice,
    sum: dice.reduce((a, b) => a + b, 0),
    marks,
    sixes,
    willDamage,
    result: marks > 0 ? markUsage(spell, def, marks) : { item: spell, depleted: false, destroyed: false },
  };
}
