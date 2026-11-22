import { getItem } from '../data/items';
import type { Mouse } from './model';
import { markItem } from './mouseOps';

/**
 * Їжа й відпочинок (Правила, с. 11): доба без їжі — Голодний, без варти відпочинку — Виснажений.
 * Застосунок сам списує пайок і кладе стан, щоб гравцеві не доводилося рахувати на папері.
 */

/** Спершу пайки, далі решта їжі; напої — в останню чергу. */
const MEAL_ORDER = ['food.rations', 'food.dried-mushrooms', 'food.cheese', 'food.honey', 'food.milk', 'food.coffee', 'food.ale-keg'];
const rank = (defId: string) => {
  const i = MEAL_ORDER.indexOf(defId);
  return i < 0 ? MEAL_ORDER.length : i;
};

export interface Meal {
  mouse: Mouse;
  /** Що з'їли; null — їжі немає. */
  foodId: string | null;
  /** Скільки витрат лишилось у цьому предметі (0 — закінчився). */
  left: number;
}

/** Поїсти: одна витрата їжі (с. 11); початий пакунок доїдається першим. Їжа знімає стан Голодний. */
export function eatMeal(m: Mouse): Meal {
  const food = m.items
    .filter((i) => getItem(i.defId).category === 'food')
    .sort((a, b) => rank(a.defId) - rank(b.defId) || b.usageMarked - a.usageMarked);
  const it = food[0];
  if (!it) return { mouse: m, foodId: null, left: 0 };
  const r = markItem(m, it.uid)!;
  const left = r.result.item ? getItem(it.defId).usageMax - r.result.item.usageMarked : 0;
  return { mouse: removeCondition(r.mouse, 'condition.hungry'), foodId: it.defId, left };
}

export const hasCondition = (m: Mouse, defId: string) => m.items.some((i) => i.defId === defId);

/** Покласти стан, якщо його ще немає. Поза сіткою — гравець сам розмістить (як Травмований у бою). */
export function addCondition(m: Mouse, defId: string, uid: string): Mouse {
  if (hasCondition(m, defId)) return m;
  return { ...m, items: [...m.items, { uid, defId, usageMarked: 0, cell: null }] };
}

export function removeCondition(m: Mouse, defId: string): Mouse {
  return { ...m, items: m.items.filter((i) => i.defId !== defId) };
}
