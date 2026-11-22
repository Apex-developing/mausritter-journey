/**
 * Черга ходів і бій (Правила, с. 10; SPEC 2.3).
 * Якщо мишенята заскочили ворогів — ходять усі першими. Інакше кожне робить
 * перевірку МОТ: успішні ходять перед ворогами, решта — після. Порядок
 * зберігається на всі раунди.
 */

export const ENEMIES = 'enemies';

import type { Fighter, FighterState } from './combat';

export interface Combat {
  round: number;
  order: string[]; // id мишенят і маркер ENEMIES
  active: number;
  /** Вороги з характеристиками (с. 22–24); без них бій — лише черга. */
  enemies?: Fighter[];
  /** Хто з групи вибув: недієздатний, загинув, утік. */
  partyState?: Record<string, FighterState>;
  /** Предмети, якими користувались, — для кидків на витрату після бою (с. 8). */
  used?: Record<string, string[]>;
  /** Перебіг бою для панелі. */
  lines?: string[];
  title?: string;
}

export function startCombat(order: string[], surprise: boolean, dexSuccess: Record<string, boolean>): Combat {
  if (surprise) return { round: 1, order: [...order, ENEMIES], active: 0 };
  const before = order.filter((id) => dexSuccess[id]);
  const after = order.filter((id) => !dexSuccess[id]);
  return { round: 1, order: [...before, ENEMIES, ...after], active: 0 };
}

export function nextTurn(c: Combat): Combat {
  const active = c.active + 1;
  return active >= c.order.length ? { ...c, round: c.round + 1, active: 0 } : { ...c, active };
}

/** Звичайна черга дослідження: хто описує дію групи. */
export function nextInQueue(order: string[], active: number): number {
  return order.length ? (active + 1) % order.length : 0;
}

/** Найманці стоять за своїм наймачем (SPEC 2.3). */
export function withHirelings(players: string[], hirelingsOf: (id: string) => string[]): string[] {
  return players.flatMap((id) => [id, ...hirelingsOf(id)]);
}
