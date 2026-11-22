import type { Rng } from './rng';

/**
 * Кубики «Маусріттер».
 *
 * Перевага / перешкода (Правила, с. 4): кинути двічі, взяти краще / гірше.
 * Для кидків на кшталт d20-рятівника «краще» — менше, але для таблиць
 * «краще» залежить від таблиці, тому тут лише механіка `low` / `high`.
 */

export type Die = 4 | 6 | 8 | 10 | 12 | 20;
export type Pick = 'normal' | 'low' | 'high';

export function roll(rng: Rng, sides: number): number {
  return rng.int(1, sides);
}

/** Сума n кубиків. */
export function rollSum(rng: Rng, n: number, sides: number): number {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += roll(rng, sides);
  return sum;
}

/** Один кубик з двох спроб: `low` — менший, `high` — більший. */
export function rollPick(rng: Rng, sides: number, pick: Pick = 'normal'): number {
  const a = roll(rng, sides);
  if (pick === 'normal') return a;
  const b = roll(rng, sides);
  return pick === 'low' ? Math.min(a, b) : Math.max(a, b);
}

/** к66: перший кубик — десятки, другий — одиниці (11..66). */
export function rollD66(rng: Rng): number {
  return roll(rng, 6) * 10 + roll(rng, 6);
}

/** Атрибут при створенні: 3к6, два найвищі (Правила, с. 6). */
export function rollAttribute(rng: Rng): number {
  const dice = [roll(rng, 6), roll(rng, 6), roll(rng, 6)].sort((a, b) => b - a);
  return dice[0] + dice[1];
}

export type SaveResult = { roll: number; success: boolean };

/**
 * Рятівний кидок: к20 ≤ атрибут — успіх (Правила, с. 4).
 * Перевага бере менший к20, перешкода — більший.
 */
export function save(
  rng: Rng,
  attribute: number,
  mode: 'normal' | 'advantage' | 'disadvantage' = 'normal',
): SaveResult {
  const pick: Pick = mode === 'advantage' ? 'low' : mode === 'disadvantage' ? 'high' : 'normal';
  const r = rollPick(rng, 20, pick);
  return { roll: r, success: r <= attribute };
}

/** Розбір виразу на кшталт «к6», «2к6», «d8», «к6/к8» (береться перший варіант). */
export function parseDice(expr: string): { n: number; sides: number } | null {
  const m = /^\s*(\d*)\s*[кkd]\s*(\d+)/i.exec(expr);
  if (!m) return null;
  return { n: m[1] ? Number(m[1]) : 1, sides: Number(m[2]) };
}
