import { SPELL_TABLE_2D8, STARTING_WEAPONS, ITEMS } from '../data/items';
import { LARGE, UNUSUAL_VALUE, VALUABLE } from '../data/world';
import { roll, rollSum } from './dice';
import type { Rng } from './rng';
import type { Treasure } from './sitegen';

/**
 * Розв'язання зустрічей і дослідження для гри без Майстра (оракул).
 * Реакція — таблиця с. 21; решта — домашні таблиці-оракули (SPEC 6.8), щоб соло-гравець
 * отримував наслідок, а не лише назву зустрічі.
 */

/** Реакція 2к6 (с. 21): 1 ворожі, 2 недружні, 3 невпевнені, 4 балакучі, 5 чуйні. */
export function reactionRoll(rng: Rng): { roll: number; level: 1 | 2 | 3 | 4 | 5 } {
  const r = rollSum(rng, 2, 6);
  const level = r <= 2 ? 1 : r <= 5 ? 2 : r <= 8 ? 3 : r <= 11 ? 4 : 5;
  return { roll: r, level };
}

/** Що отримують мишенята: предмет, зернятка або найманця. Назва — ідентифікатор тексту. */
export type Grant =
  | { kind: 'item'; defId: string; nameId?: string; value?: number; usageMarked?: number }
  | { kind: 'pips'; amount: number }
  | { kind: 'hireling'; type: string }
  | { kind: 'heal' }
  | { kind: 'rumour' }
  | { kind: 'reveal' };

const GEAR_WITH_COST = ITEMS.filter((d) => d.category === 'gear' && d.cost && d.cost <= 100).map((d) => d.id);

/** Скарб зі с. 38 → що реально кладемо в інвентар. */
export function treasureGrants(rng: Rng, t: Treasure): Grant[] {
  switch (t.kind) {
    case 'pips':
      return [{ kind: 'pips', amount: t.amount }];
    case 'spell':
      return [{ kind: 'item', defId: t.itemId }];
    case 'sword': {
      const defId = t.weaponClass === 'light' ? 'weapon.dagger' : t.weaponClass === 'heavy' ? 'weapon.spear' : 'weapon.sword';
      return [{ kind: 'item', defId, nameId: `sword.${t.swordN}`, value: 0 }];
    }
    case 'trinket':
      return [{ kind: 'item', defId: 'treasure.small', nameId: `treasure.trinket.${t.n}`, value: 0 }];
    case 'valuable': {
      const [value, slots] = VALUABLE[t.n - 1];
      return [{ kind: 'item', defId: slots > 1 ? 'treasure.wide' : 'treasure.small', nameId: `treasure.valuable.${t.n}`, value }];
    }
    case 'unusual':
      return [{ kind: 'item', defId: 'treasure.small', nameId: `treasure.unusual.${t.n}`, value: UNUSUAL_VALUE[t.n - 1] }];
    case 'large': {
      const [value, slots] = LARGE[t.n - 1];
      return [{ kind: 'item', defId: slots > 2 ? 'treasure.big' : 'treasure.wide', nameId: `treasure.large.${t.n}`, value }];
    }
    case 'useful':
      switch (t.n) {
        case 1:
          return Array.from({ length: roll(rng, 6) }, () => ({ kind: 'item' as const, defId: 'food.rations' }));
        case 2:
          return Array.from({ length: roll(rng, 6) }, () => ({ kind: 'item' as const, defId: 'light.torches' }));
        case 3:
          return [{ kind: 'item', defId: rng.pick(STARTING_WEAPONS) }];
        case 4:
          return [{ kind: 'item', defId: 'armour.light' }];
        case 5:
          return [{ kind: 'item', defId: rng.pick(GEAR_WITH_COST) }];
        default:
          return [{ kind: 'hireling', type: 'hireling.labourer' }];
      }
  }
}

/** Дари чуйних істот к6 (домашня таблиця): фея, що дарує, справді щось дарує. */
export function giftRoll(rng: Rng): { n: number; grants: Grant[] } {
  const n = roll(rng, 6);
  const grants: Grant[] =
    n === 1
      ? [{ kind: 'item', defId: SPELL_TABLE_2D8[rollSum(rng, 2, 8) - 2] }]
      : n === 2
        ? [{ kind: 'item', defId: 'treasure.small', nameId: `treasure.trinket.${roll(rng, 6)}`, value: 0 }]
        : n === 3
          ? [{ kind: 'item', defId: 'food.rations' }]
          : n === 4
            ? [{ kind: 'item', defId: 'light.torches' }]
            : n === 5
              ? [{ kind: 'heal' }]
              : treasureGrants(rng, { kind: 'useful', n: roll(rng, 5) });
  return { n, grants };
}

/** Що пропонують балакучі к6 (домашня таблиця): 1–2 чутка, 3–4 обмін, 5–6 дорога до цікавого місця. */
export function offerRoll(rng: Rng): { n: number; kind: 'rumour' | 'trade' | 'reveal' } {
  const n = roll(rng, 6);
  return { n, kind: n <= 2 ? 'rumour' : n <= 4 ? 'trade' : 'reveal' };
}

/** Що продають мандрівці при обміні: три речі з цінами с. 44. */
export function tradeStock(rng: Rng): string[] {
  const pool = ITEMS.filter((d) => d.cost && d.category !== 'condition' && d.cost <= 150).map((d) => d.id);
  return rng.shuffle(pool).slice(0, 3);
}

/**
 * Дослідження місця на гексі к6 (домашня таблиця): 1 зустріч, 2 знахідка, 3 чутка,
 * 4 сліди (знамення), 5–6 зачіпка — кожен результат щось змінює в грі.
 */
export function exploreRoll(rng: Rng): { n: number; kind: 'encounter' | 'find' | 'rumour' | 'omen' | 'clue' } {
  const n = roll(rng, 6);
  const kind = n === 1 ? 'encounter' : n === 2 ? 'find' : n === 3 ? 'rumour' : n === 4 ? 'omen' : 'clue';
  return { n, kind };
}

export type ClueKind = 'trail' | 'traveller' | 'cache' | 'camp';

/**
 * Зачіпка к6 (домашня таблиця) замість порожнього «спокійно»:
 * 1–2 стежка до цікавого місця (гекс стає відомим), 3–4 мешканець чи мандрівник,
 * готовий говорити, 5 схованка (дрібна знахідка), 6 затишна місцина — тут можна безпечно відпочити.
 */
export function clueRoll(rng: Rng): { n: number; kind: ClueKind } {
  const n = roll(rng, 6);
  return { n, kind: n <= 2 ? 'trail' : n <= 4 ? 'traveller' : n === 5 ? 'cache' : 'camp' };
}

/** Знахідка під час дослідження: скарб с. 38, але без мечів і великих скарбів посеред поля. */
export function findRoll(rng: Rng): Treasure {
  const r = roll(rng, 6);
  if (r <= 2) return { kind: 'pips', amount: roll(rng, 6) * 5 };
  if (r === 3) return { kind: 'trinket', n: roll(rng, 6) };
  if (r === 4) return { kind: 'unusual', n: roll(rng, 3) };
  return { kind: 'useful', n: roll(rng, 5) };
}

/** Пошук провізії (с. 11): варта в дикій місцевості → пайок на к3 витрати. */
export function forage(rng: Rng): { uses: number; grant: Grant } {
  const uses = roll(rng, 3);
  return { uses, grant: { kind: 'item', defId: 'food.rations', usageMarked: 3 - uses } };
}

/** Оракул «так/ні» для соло (домашнє правило): к6 1 — ні, і…; 2 — ні; 3 — ні, але…; 4 — так, але…; 5 — так; 6 — так, і… */
export function oracleYesNo(rng: Rng, likely: 'unlikely' | 'even' | 'likely' = 'even'): number {
  const shift = likely === 'likely' ? 1 : likely === 'unlikely' ? -1 : 0;
  return Math.max(1, Math.min(6, roll(rng, 6) + shift));
}
