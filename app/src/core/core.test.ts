import { describe, expect, it } from 'vitest';
import { createRng } from './rng';
import { parseDice, rollAttribute, rollD66, rollPick, save } from './dice';
import { distance, hexCount, key, neighbours, ring, spiral } from './hex';
import { HIRELING_GRID, PLAYER_GRID, checkPlace, firstFreeCell, type Placeable } from './inventory';

describe('rng', () => {
  it('одне зерно — та сама послідовність', () => {
    const a = createRng('mouse');
    const b = createRng('mouse');
    expect(Array.from({ length: 5 }, () => a.int(1, 20))).toEqual(
      Array.from({ length: 5 }, () => b.int(1, 20)),
    );
  });

  it('гілки незалежні від порядку використання батька', () => {
    const a = createRng('seed');
    a.next();
    a.next();
    const b = createRng('seed');
    expect(a.fork('hexes').next()).toBe(b.fork('hexes').next());
    expect(a.fork('hexes').next()).not.toBe(a.fork('rumours').next());
  });

  it('int охоплює обидві межі і не виходить за них', () => {
    const rng = createRng('range');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(rng.int(1, 6));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('dice', () => {
  it('к66 дає лише цифри 1–6', () => {
    const rng = createRng('d66');
    for (let i = 0; i < 500; i++) {
      const v = rollD66(rng);
      expect(Math.floor(v / 10)).toBeGreaterThanOrEqual(1);
      expect(Math.floor(v / 10)).toBeLessThanOrEqual(6);
      expect(v % 10).toBeGreaterThanOrEqual(1);
      expect(v % 10).toBeLessThanOrEqual(6);
    }
  });

  it('атрибут у межах 2–12', () => {
    const rng = createRng('attr');
    for (let i = 0; i < 500; i++) {
      const v = rollAttribute(rng);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(12);
    }
  });

  it('low у середньому менше за high', () => {
    const rng = createRng('adv');
    let low = 0;
    let high = 0;
    for (let i = 0; i < 2000; i++) {
      low += rollPick(rng, 6, 'low');
      high += rollPick(rng, 6, 'high');
    }
    expect(low).toBeLessThan(high);
  });

  it('рятівник: успіх, коли к20 ≤ атрибут', () => {
    const rng = createRng('save');
    for (let i = 0; i < 200; i++) {
      const r = save(rng, 10);
      expect(r.success).toBe(r.roll <= 10);
    }
  });

  it('розбирає українські й латинські позначення', () => {
    expect(parseDice('к6')).toEqual({ n: 1, sides: 6 });
    expect(parseDice('2к6')).toEqual({ n: 2, sides: 6 });
    expect(parseDice('d10')).toEqual({ n: 1, sides: 10 });
    expect(parseDice('к6/к8')).toEqual({ n: 1, sides: 6 });
    expect(parseDice('меч')).toBeNull();
  });
});

describe('hex', () => {
  it('кількість гексів за радіусом', () => {
    expect([0, 1, 2, 3, 4].map(hexCount)).toEqual([1, 7, 19, 37, 61]);
    expect(spiral(3)).toHaveLength(37);
  });

  it('нумерація збігається з паперовим шаблоном', () => {
    const byN = new Map(spiral(2).map((h) => [h.n, key(h)]));
    expect(byN.get(1)).toBe('0,0');
    expect(byN.get(2)).toBe('0,-1'); // північ
    expect(byN.get(3)).toBe('1,-1'); // північний схід
    expect(byN.get(5)).toBe('0,1'); // південь
    expect(byN.get(8)).toBe('0,-2'); // північ, друге кільце
    expect(byN.get(11)).toBe('2,-1'); // схід
    expect(byN.get(14)).toBe('0,2'); // південь
    expect(byN.get(17)).toBe('-2,1'); // захід
    expect(byN.get(19)).toBe('-1,-1');
  });

  it('кожен гекс кільця на правильній відстані, без повторів', () => {
    for (let r = 1; r <= 4; r++) {
      const hs = ring(r);
      expect(hs).toHaveLength(6 * r);
      expect(new Set(hs.map(key)).size).toBe(6 * r);
      for (const h of hs) expect(distance(h)).toBe(r);
    }
  });

  it('сусіди на відстані 1', () => {
    for (const n of neighbours({ q: 2, r: -1 })) expect(distance(n, { q: 2, r: -1 })).toBe(1);
  });
});

describe('inventory', () => {
  const all = ['paw', 'body', 'pack'] as const;
  const item = (uid: string, w: 1 | 2, h: 1 | 2, cell: Placeable['cell'] = null): Placeable => ({
    uid,
    shape: { w, h },
    allowedZones: all,
    cell,
  });

  it('квадрат кладеться в будь-яку вільну клітинку', () => {
    for (let col = 0; col < 5; col++)
      for (let row = 0; row < 2; row++)
        expect(checkPlace(PLAYER_GRID, [], item('a', 1, 1), { col, row })).toBeNull();
  });

  it('важка зброя 1×2 займає обидві лапи і не влазить у нижній ряд', () => {
    expect(checkPlace(PLAYER_GRID, [], item('a', 1, 2), { col: 0, row: 0 })).toBeNull();
    expect(checkPlace(PLAYER_GRID, [], item('a', 1, 2), { col: 0, row: 1 })).toBe('out-of-grid');
  });

  it('легкий обладунок 2×1 лягає на лапу й тіло, але не за край сітки', () => {
    expect(checkPlace(PLAYER_GRID, [], item('a', 2, 1), { col: 0, row: 1 })).toBeNull();
    expect(checkPlace(PLAYER_GRID, [], item('a', 2, 1), { col: 4, row: 0 })).toBe('out-of-grid');
  });

  it('зайнята клітинка блокує, а сам предмет — ні', () => {
    const sword = item('sword', 1, 1, { col: 0, row: 0 });
    expect(checkPlace(PLAYER_GRID, [sword], item('x', 1, 2), { col: 0, row: 0 })).toBe('occupied');
    expect(checkPlace(PLAYER_GRID, [sword], sword, { col: 0, row: 0 })).toBeNull();
  });

  it('дозволені зони обмежують розміщення', () => {
    const packOnly: Placeable = { ...item('c', 1, 1), allowedZones: ['pack'] };
    expect(checkPlace(PLAYER_GRID, [], packOnly, { col: 0, row: 0 })).toBe('zone-not-allowed');
    expect(checkPlace(PLAYER_GRID, [], packOnly, { col: 2, row: 0 })).toBeNull();
  });

  it('найманець: 2 лапи + 4 запаковані', () => {
    expect(checkPlace(HIRELING_GRID, [], item('a', 1, 1), { col: 2, row: 1 })).toBeNull();
    expect(checkPlace(HIRELING_GRID, [], item('a', 1, 1), { col: 3, row: 0 })).toBe('out-of-grid');
  });

  it('firstFreeCell спершу шукає в рюкзаку', () => {
    expect(firstFreeCell(PLAYER_GRID, [], item('a', 1, 1))).toEqual({ col: 2, row: 0 });
    const full = [2, 3, 4].flatMap((col) => [0, 1].map((row) => item(`${col}${row}`, 1, 1, { col, row })));
    expect(firstFreeCell(PLAYER_GRID, full, item('a', 1, 1))).toEqual({ col: 1, row: 0 });
  });
});
