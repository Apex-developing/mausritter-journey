import { weatherBand, type Season } from '../data/world';
import { roll, rollSum } from './dice';
import type { Rng } from './rng';

/**
 * Трекер часу (Правила, с. 11, 20–21; SPEC 6.6).
 * Хід ≈ 10 хвилин, варта = 36 ходів ≈ 6 годин, доба = 4 варти.
 * Варти: 0 ранок, 1 день, 2 вечір, 3 ніч — у тому ж порядку, що й освітлення мапи.
 */

export type Watch = 0 | 1 | 2 | 3;
export const TURNS_PER_WATCH = 36;
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface Clock {
  day: number;
  watch: Watch;
  turn: number; // 0..35 у межах варти
  season: Season;
  weatherId: string;
  /** Чи була сьогодні варта відпочинку і чи їли (с. 11, 21) — для нагадувань. */
  restedToday: boolean;
  ateToday: boolean;
  /** Ходи зі світлом від останньої позначки витрати (кожні 6 — позначка, с. 8). */
  lightTurns: number;
}

export type ClockEvent =
  | { kind: 'newDay'; day: number }
  | { kind: 'weather'; weatherId: string; roll: number }
  | { kind: 'remindExhausted' }
  | { kind: 'remindHungry' }
  | { kind: 'encounter'; roll: number; hour?: number } // к6 = 1 — зустріч, к12 — година
  | { kind: 'omen'; roll: number } // к6 = 2 — знамення
  | { kind: 'quiet'; roll: number }
  | { kind: 'siteEncounterCheck' }
  | { kind: 'lightUsage' };

export function newClock(rng: Rng, season: Season = 'spring'): Clock {
  const c: Clock = { day: 1, watch: 0, turn: 0, season, weatherId: '', restedToday: false, ateToday: false, lightTurns: 0 };
  return { ...c, weatherId: rollWeather(rng, season).weatherId };
}

export function rollWeather(rng: Rng, season: Season): { weatherId: string; roll: number } {
  const r = rollSum(rng, 2, 6);
  return { weatherId: `weather.${season}.${weatherBand(r)}`, roll: r };
}

/** Кидок на зустріч у дикій місцевості: на початку ранкової і вечірньої варти (с. 21). */
export function wildernessEncounterRoll(rng: Rng, encounterOn: number[] = [1], omenOn: number[] = [2]): ClockEvent {
  const r = roll(rng, 6);
  if (encounterOn.includes(r)) return { kind: 'encounter', roll: r, hour: roll(rng, 12) };
  if (omenOn.includes(r)) return { kind: 'omen', roll: r };
  return { kind: 'quiet', roll: r };
}

export interface AdvanceOptions {
  /** Група в дикій місцевості — кидати на зустріч на ранковій і вечірній варті. */
  wilderness: boolean;
  /** Зона «Дикі землі» (домашнє правило): зустріч на 1–2, знамення на 3. */
  wilds?: boolean;
  /** Ця варта — відпочинок (тривалий відпочинок займає варту). */
  resting?: boolean;
}

/** Наступна варта. Перехід через ніч — нова доба: погода й нагадування. */
export function advanceWatch(rng: Rng, c: Clock, o: AdvanceOptions): { clock: Clock; events: ClockEvent[] } {
  const events: ClockEvent[] = [];
  let next: Clock = { ...c, turn: 0, restedToday: c.restedToday || !!o.resting };
  const nextWatch = ((c.watch + 1) % 4) as Watch;
  if (nextWatch === 0) {
    if (!next.restedToday) events.push({ kind: 'remindExhausted' });
    if (!next.ateToday) events.push({ kind: 'remindHungry' });
    const w = rollWeather(rng, c.season);
    next = { ...next, day: c.day + 1, restedToday: false, ateToday: false, weatherId: w.weatherId };
    events.push({ kind: 'newDay', day: next.day }, { kind: 'weather', ...w });
  }
  next.watch = nextWatch;
  if (o.wilderness && (nextWatch === 0 || nextWatch === 2)) {
    events.push(o.wilds ? wildernessEncounterRoll(rng, [1, 2], [3]) : wildernessEncounterRoll(rng));
  }
  return { clock: next, events };
}

/** Кілька варт поспіль (перехід складною місцевістю — дві). */
export function advanceWatches(rng: Rng, c: Clock, n: number, o: AdvanceOptions) {
  let clock = c;
  const events: ClockEvent[] = [];
  for (let i = 0; i < n; i++) {
    const r = advanceWatch(rng, clock, o);
    clock = r.clock;
    events.push(...r.events);
  }
  return { clock, events };
}

/**
 * Хід у локації (с. 20). Кожен третій хід — кидок на зустріч;
 * ходи зі світлом лічимо і кожен шостий нагадуємо про витрату джерела світла.
 */
export function advanceTurn(rng: Rng, c: Clock, o: { lit: boolean; siteTurn?: number }): { clock: Clock; events: ClockEvent[] } {
  const events: ClockEvent[] = [];
  let next: Clock = { ...c, turn: c.turn + 1 };
  if (o.lit) {
    next.lightTurns = c.lightTurns + 1;
    if (next.lightTurns >= 6) {
      next.lightTurns = 0;
      events.push({ kind: 'lightUsage' });
    }
  }
  if (o.siteTurn !== undefined && o.siteTurn > 0 && o.siteTurn % 3 === 0) events.push({ kind: 'siteEncounterCheck' });
  if (next.turn >= TURNS_PER_WATCH) {
    const w = advanceWatch(rng, { ...next, turn: 0 }, { wilderness: false });
    next = w.clock;
    events.push(...w.events);
  }
  return { clock: next, events };
}

export type RestKind = 'short' | 'long' | 'full';
