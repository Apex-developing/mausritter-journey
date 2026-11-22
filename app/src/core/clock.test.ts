import { describe, expect, it } from 'vitest';
import { advanceTurn, advanceWatch, advanceWatches, newClock, rollWeather, type Clock } from './clock';
import { ENEMIES, nextTurn, startCombat, withHirelings } from './initiative';
import { createRng } from './rng';

const base = (): Clock => ({ ...newClock(createRng('c')), watch: 0 });

describe('трекер часу', () => {
  it('погода за порою року в межах таблиці', () => {
    for (let i = 0; i < 200; i++) {
      const w = rollWeather(createRng(`w${i}`), 'winter');
      expect(w.weatherId).toMatch(/^weather\.winter\.[1-5]$/);
      expect(w.roll).toBeGreaterThanOrEqual(2);
    }
  });

  it('чотири варти — нова доба з погодою і нагадуваннями', () => {
    const { clock, events } = advanceWatches(createRng('d'), base(), 4, { wilderness: false });
    expect(clock.day).toBe(2);
    expect(clock.watch).toBe(0);
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain('newDay');
    expect(kinds).toContain('weather');
    expect(kinds).toContain('remindExhausted');
    expect(kinds).toContain('remindHungry');
  });

  it('відпочинок і їжа знімають нагадування', () => {
    let c: Clock = { ...base(), ateToday: true };
    c = advanceWatch(createRng('r'), c, { wilderness: false, resting: true }).clock;
    const { events } = advanceWatches(createRng('r2'), c, 3, { wilderness: false });
    expect(events.map((e) => e.kind)).not.toContain('remindExhausted');
    expect(events.map((e) => e.kind)).not.toContain('remindHungry');
  });

  it('у дикій місцевості кидок на зустріч лише на ранковій і вечірній варті', () => {
    const { events } = advanceWatches(createRng('e'), base(), 4, { wilderness: true });
    const checks = events.filter((e) => ['encounter', 'omen', 'quiet'].includes(e.kind));
    expect(checks).toHaveLength(2); // вечір (watch 2) і ранок нової доби (watch 0)
  });

  it('у диких землях зустрічі частіші', () => {
    let normal = 0;
    let wilds = 0;
    for (let i = 0; i < 400; i++) {
      const c: Clock = { ...base(), watch: 1 };
      if (advanceWatch(createRng(`n${i}`), c, { wilderness: true }).events.some((e) => e.kind === 'encounter')) normal++;
      if (advanceWatch(createRng(`n${i}`), c, { wilderness: true, wilds: true }).events.some((e) => e.kind === 'encounter')) wilds++;
    }
    expect(wilds).toBeGreaterThan(normal);
  });

  it('36 ходів = варта; кожні 6 ходів зі світлом — витрата', () => {
    let c = base();
    let light = 0;
    for (let i = 0; i < 36; i++) {
      const r = advanceTurn(createRng(`t${i}`), c, { lit: true });
      c = r.clock;
      light += r.events.filter((e) => e.kind === 'lightUsage').length;
    }
    expect(c.watch).toBe(1);
    expect(c.turn).toBe(0);
    expect(light).toBe(6);
  });
});

describe('бій', () => {
  it('без несподіванки: успішні перевірки МОТ перед ворогами', () => {
    const c = startCombat(['a', 'b', 'c'], false, { a: false, b: true, c: true });
    expect(c.order).toEqual(['b', 'c', ENEMIES, 'a']);
  });

  it('заскочили зненацька: усі мишенята першими', () => {
    expect(startCombat(['a', 'b'], true, {}).order).toEqual(['a', 'b', ENEMIES]);
  });

  it('після останнього — новий раунд, той самий порядок', () => {
    let c = startCombat(['a', 'b'], true, {});
    for (let i = 0; i < 3; i++) c = nextTurn(c);
    expect(c.round).toBe(2);
    expect(c.active).toBe(0);
  });

  it('найманці стоять за наймачем', () => {
    expect(withHirelings(['p1', 'p2'], (id) => (id === 'p1' ? ['h1'] : []))).toEqual(['p1', 'h1', 'p2']);
  });
});
