import { getItem } from '../data/items';
import { placeable } from './character';
import { PLAYER_GRID, HIRELING_GRID, checkPlace, firstFreeCell, type Cell, type GridLayout } from './inventory';
import type { ItemInstance, Mouse, Stat } from './model';
import { clearUsage, markUsage, type UsageResult } from './usage';

/**
 * Чисті операції над мишеням: кожна повертає нове мишеня і не змінює старе.
 * Сховище тримає попередні версії — так працює «Скасувати».
 */

export const gridOf = (m: Mouse): GridLayout => (m.kind === 'hireling' ? HIRELING_GRID : PLAYER_GRID);

const replaceItem = (m: Mouse, uid: string, next: ItemInstance | null): Mouse => ({
  ...m,
  items: next ? m.items.map((i) => (i.uid === uid ? next : i)) : m.items.filter((i) => i.uid !== uid),
});

/**
 * Додати предмет. Якщо бажана клітинка зайнята — перша вільна; якщо місця немає,
 * предмет лягає поза сітку і мишеня стає перевантаженим (Правила, с. 8).
 */
export function addItem(m: Mouse, defId: string, uid: string, at?: Cell): Mouse {
  const def = getItem(defId);
  const placed = m.items.map(placeable);
  const probe = { uid, shape: def.shape, allowedZones: def.allowedZones };
  const grid = gridOf(m);
  const cell =
    at && checkPlace(grid, placed, probe, at) === null ? at : firstFreeCell(grid, placed, probe);
  return { ...m, items: [...m.items, { uid, defId, usageMarked: 0, cell }] };
}

/** Перемістити предмет; null — якщо туди не можна. */
export function moveItem(m: Mouse, uid: string, to: Cell | null): Mouse | null {
  const it = m.items.find((i) => i.uid === uid);
  if (!it) return null;
  if (to && checkPlace(gridOf(m), m.items.map(placeable), placeable(it), to) !== null) return null;
  return replaceItem(m, uid, { ...it, cell: to });
}

export function removeItem(m: Mouse, uid: string): Mouse {
  return { ...m, items: m.items.filter((i) => i.uid !== uid), grit: m.grit.filter((g) => g !== uid) };
}

export function markItem(m: Mouse, uid: string, count = 1): { mouse: Mouse; result: UsageResult } | null {
  const it = m.items.find((i) => i.uid === uid);
  if (!it) return null;
  const result = markUsage(it, getItem(it.defId), count);
  return { mouse: replaceItem(m, uid, result.item), result };
}

export function unmarkItem(m: Mouse, uid: string, count = 1): Mouse {
  const it = m.items.find((i) => i.uid === uid);
  return it ? replaceItem(m, uid, clearUsage(it, count)) : m;
}

/** Перевантаження: є предмети або стани поза сіткою (с. 8). */
export function isEncumbered(m: Mouse): boolean {
  return m.items.some((i) => i.cell === null && !m.grit.includes(i.uid));
}

export type StatKey = 'str' | 'dex' | 'wil' | 'hp';

/** Змінити поточне або максимальне значення; поточне не виходить за 0..макс. */
export function setStat(m: Mouse, key: StatKey, part: keyof Stat, value: number): Mouse {
  const s = m[key];
  const next: Stat =
    part === 'max'
      ? { max: Math.max(0, value), current: Math.min(s.current, Math.max(0, value)) }
      : { max: s.max, current: Math.max(0, Math.min(s.max, value)) };
  return { ...m, [key]: next };
}
