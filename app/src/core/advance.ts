import { LEVELS } from '../data/character';
import { getItem } from '../data/items';
import { placeable } from './character';
import { roll, rollSum } from './dice';
import { firstFreeCell, occupancy } from './inventory';
import type { Mouse, Stat } from './model';
import { gridOf } from './mouseOps';
import type { Rng } from './rng';

/** Розвиток, витримка, банк і гаманець (Правила, с. 8, 11). */

/** Скільки ПД треба для рівня `level` (1-й — 0; 5+ — +5000 за кожен). */
export function xpForLevel(level: number): number {
  if (level <= 4) return LEVELS[level - 1].xp;
  return LEVELS[3].xp + (level - 4) * 5000;
}

export const hpDiceFor = (level: number) => Math.min(4, level);
export const gritFor = (level: number) => (level >= 5 ? 3 : LEVELS[Math.min(level, 4) - 1].grit);
export const canLevelUp = (m: Mouse) => m.xp >= xpForLevel(m.level + 1);

export interface LevelUpReport {
  attrRolls: { key: 'str' | 'dex' | 'wil'; roll: number; raised: boolean }[];
  hpRoll: number;
  hpBefore: number;
  hpAfter: number;
}

/**
 * Перехід на наступний рівень (с. 11):
 *  - к20 за кожен атрибут; більше за поточний максимум — +1;
 *  - кістки захисту нового рівня; більше за ПЗ — нове значення, інакше +1.
 */
export function levelUp(rng: Rng, m: Mouse): { mouse: Mouse; report: LevelUpReport } {
  const next = m.level + 1;
  const bump = (s: Stat, by: number): Stat => ({ max: s.max + by, current: s.current + by });
  const out: Mouse = { ...m, level: next };
  const attrRolls = (['str', 'dex', 'wil'] as const).map((key) => {
    const r = roll(rng, 20);
    const raised = r > m[key].max;
    if (raised) out[key] = bump(m[key], 1);
    return { key, roll: r, raised };
  });
  const hpRoll = rollSum(rng, hpDiceFor(next), 6);
  const hpAfter = hpRoll > m.hp.max ? hpRoll : m.hp.max + 1;
  out.hp = { max: hpAfter, current: m.hp.current + (hpAfter - m.hp.max) };
  return { mouse: out, report: { attrRolls, hpRoll, hpBefore: m.hp.max, hpAfter } };
}

/** Перші 250 зерняток — у кишенях; кожні наступні 250 займають слот (с. 9). */
export const purseSlots = (pips: number) => Math.max(0, Math.ceil((pips - 250) / 250));

/** Вільні клітинки сітки. */
export function freeCells(m: Mouse): number {
  const g = gridOf(m);
  return g.cols * g.rows - occupancy(m.items.map(placeable)).size;
}

/** Гаманець не влазить у вільні слоти — мишеня перевантажене. */
export const purseOverflows = (m: Mouse) => purseSlots(m.pips) > freeCells(m);

/** Комісія банку 1 % від вартості при вилученні, мінімум 1 зернятко (с. 8). */
export const bankFee = (value: number) => (value > 0 ? Math.max(1, Math.ceil(value / 100)) : 0);

export function depositPips(m: Mouse, n: number): Mouse | null {
  if (n <= 0 || n > m.pips) return null;
  return { ...m, pips: m.pips - n, bank: { ...m.bank, pips: m.bank.pips + n } };
}

export function withdrawPips(m: Mouse, n: number): Mouse | null {
  const fee = bankFee(n);
  if (n <= 0 || n + fee > m.bank.pips) return null;
  return { ...m, pips: m.pips + n, bank: { ...m.bank, pips: m.bank.pips - n - fee } };
}

export function depositItem(m: Mouse, uid: string): Mouse | null {
  const it = m.items.find((i) => i.uid === uid);
  if (!it || getItem(it.defId).category === 'condition') return null; // стани в банк не здаються
  return {
    ...m,
    items: m.items.filter((i) => i.uid !== uid),
    bank: { ...m.bank, items: [...m.bank.items, { ...it, cell: null }] },
  };
}

/** Забрати предмет: комісію платимо з банківських зерняток, а як не вистачає — з гаманця. */
export function withdrawItem(m: Mouse, uid: string): Mouse | null {
  const it = m.bank.items.find((i) => i.uid === uid);
  if (!it) return null;
  const def = getItem(it.defId);
  const fee = bankFee(def.cost ?? 0);
  const fromBank = Math.min(fee, m.bank.pips);
  const fromPurse = fee - fromBank;
  if (fromPurse > m.pips) return null;
  const cell = firstFreeCell(gridOf(m), m.items.map(placeable), { uid, shape: def.shape, allowedZones: def.allowedZones });
  return {
    ...m,
    pips: m.pips - fromPurse,
    items: [...m.items, { ...it, cell }],
    bank: { pips: m.bank.pips - fromBank, items: m.bank.items.filter((i) => i.uid !== uid) },
  };
}

/** Стан у клітинку витримки: лише стани і лише поки є вільна витримка (с. 11). */
export function putInGrit(m: Mouse, uid: string): Mouse | null {
  const it = m.items.find((i) => i.uid === uid);
  if (!it || getItem(it.defId).category !== 'condition') return null;
  if (m.grit.includes(uid) || m.grit.length >= gritFor(m.level)) return null;
  return { ...m, grit: [...m.grit, uid], items: m.items.map((i) => (i.uid === uid ? { ...i, cell: null } : i)) };
}

/** Поміняти два атрибути місцями — дозволено при створенні (с. 6). */
export function swapAttributes(m: Mouse, a: 'str' | 'dex' | 'wil', b: 'str' | 'dex' | 'wil'): Mouse {
  return { ...m, [a]: m[b], [b]: m[a] };
}
