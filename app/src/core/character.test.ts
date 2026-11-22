import { describe, expect, it } from 'vitest';
import { BACKGROUNDS } from '../data/character';
import { ITEMS, SPELL_TABLE_2D8, getItem, itemById } from '../data/items';
import { PREGENS, instantiatePregen } from '../data/pregens';
import { BACKGROUND_NAMES, DETAIL_TEXT, FIRST_NAMES, SURNAMES } from '../data/uk/character';
import { ITEM_TEXT } from '../data/uk/items';
import { generateMouse, placeable } from './character';
import { PLAYER_GRID, checkPlace, occupancy } from './inventory';
import type { Mouse } from './model';
import { createRng } from './rng';

/** Жоден предмет не перекриває інший і не виходить за межі сітки. */
function assertValidInventory(m: Mouse) {
  const placed = m.items.filter((i) => i.cell);
  for (const it of placed) {
    const others = placed.filter((o) => o.uid !== it.uid).map(placeable);
    expect(checkPlace(PLAYER_GRID, others, placeable(it), it.cell!), `${it.defId} у ${JSON.stringify(it.cell)}`).toBeNull();
  }
  // Сума покритих клітинок = кількість зайнятих (немає накладань).
  const covered = placed.reduce((s, it) => s + getItem(it.defId).shape.w * getItem(it.defId).shape.h, 0);
  expect(occupancy(placed.map(placeable)).size).toBe(covered);
}

describe('дані', () => {
  it('36 передісторій покривають усі пари ПЗ × зернятка', () => {
    expect(BACKGROUNDS).toHaveLength(36);
    expect(new Set(BACKGROUNDS.map((b) => `${b.hp}/${b.pips}`)).size).toBe(36);
  });

  it('усі предмети з передісторій є в каталозі', () => {
    for (const b of BACKGROUNDS)
      for (const g of [b.a, b.b]) if ('item' in g) expect(itemById.has(g.item), `${b.id}: ${g.item}`).toBe(true);
  });

  it('кожен предмет і передісторія мають українську назву', () => {
    for (const it of ITEMS) expect(ITEM_TEXT[it.id]?.name, it.id).toBeTruthy();
    for (const b of BACKGROUNDS) expect(BACKGROUND_NAMES[b.id], b.id).toBeTruthy();
  });

  it('таблиці імен і деталей повні', () => {
    expect(FIRST_NAMES).toHaveLength(100);
    expect(SURNAMES).toHaveLength(20);
    expect(Object.keys(DETAIL_TEXT)).toHaveLength(36);
    expect(SPELL_TABLE_2D8).toHaveLength(15); // 2..16
  });
});

describe('генерація мишеняти', () => {
  it('одне зерно — те саме мишеня', () => {
    const a = generateMouse(createRng('mouse-42'));
    const b = generateMouse(createRng('mouse-42'));
    expect(a).toEqual(b);
  });

  it('у 500 мишенят атрибути, ПЗ і зернятка в межах правил, інвентар коректний', () => {
    for (let i = 0; i < 500; i++) {
      const { mouse } = generateMouse(createRng(`m${i}`));
      for (const s of [mouse.str, mouse.dex, mouse.wil]) {
        expect(s.max).toBeGreaterThanOrEqual(2);
        expect(s.max).toBeLessThanOrEqual(12);
      }
      expect(mouse.hp.max).toBeGreaterThanOrEqual(1);
      expect(mouse.hp.max).toBeLessThanOrEqual(6);
      const ids = mouse.items.map((x) => x.defId);
      expect(ids).toContain('light.torches');
      expect(ids).toContain('food.rations');
      expect(mouse.items.some((x) => getItem(x.defId).category === 'weapon')).toBe(true);
      assertValidInventory(mouse);
    }
  });

  it('слабке мишеня (найвищий ≤ 7) отримує обидва додаткові предмети', () => {
    // Шукаємо зерно зі слабким мишеням — так тест не залежить від конкретних чисел генератора.
    for (let i = 0; i < 5000; i++) {
      const { mouse, hirelings } = generateMouse(createRng(`weak${i}`));
      if (Math.max(mouse.str.max, mouse.dex.max, mouse.wil.max) > 7) continue;
      // 2 від передісторії + 2 додаткові + зброя + смолоскипи + пайки (мінус найманці замість предметів)
      const extraCount = mouse.items.length + hirelings.length;
      expect(extraCount).toBeGreaterThanOrEqual(7);
      return;
    }
    throw new Error('не знайшлося слабкого мишеняти за 5000 спроб');
  });

  it('передісторія з найманцем дає найманця з роботодавцем', () => {
    // Пастух жуків: ПЗ 2, зернятка 2
    for (let i = 0; i < 3000; i++) {
      const { mouse, hirelings } = generateMouse(createRng(`beetle${i}`));
      if (mouse.backgroundId !== 'bg.beetleherd') continue;
      expect(hirelings.some((h) => h.hirelingType === 'hireling.loyal-beetle' && h.employerId === mouse.id)).toBe(true);
      return;
    }
    throw new Error('не знайшлося пастуха жуків');
  });
});

describe('прегени', () => {
  it('усі шість будуються, без перевантаження, найвищий атрибут ≥ 10', () => {
    expect(PREGENS).toHaveLength(6);
    for (const p of PREGENS) {
      const { mouse } = instantiatePregen(p.id);
      assertValidInventory(mouse);
      expect(mouse.items.every((i) => i.cell !== null), `${p.id}: перевантаження`).toBe(true);
      expect(Math.max(mouse.str.max, mouse.dex.max, mouse.wil.max)).toBeGreaterThanOrEqual(10);
    }
  });

  it('зброя в домінуючій лапі, обладунки на тілі', () => {
    const at = (id: string, defId: string) => instantiatePregen(id).mouse.items.find((i) => i.defId === defId)?.cell;
    expect(at('leader', 'weapon.sword')).toEqual({ col: 0, row: 0 });
    expect(at('warrior', 'weapon.hammer')).toEqual({ col: 0, row: 0 });
    expect(at('warrior', 'weapon.dagger')).toEqual({ col: 0, row: 1 });
    expect(at('archer', 'weapon.bow')).toEqual({ col: 0, row: 0 });
    expect(at('archer', 'ammo.arrows')).toEqual({ col: 1, row: 0 });
    expect(at('wizard', 'armour.lead-coat')).toEqual({ col: 1, row: 0 });
    expect(at('wizard', 'spell.magic-missile')).toEqual({ col: 0, row: 1 });
    expect(at('healer', 'spell.heal')).toEqual({ col: 0, row: 1 });
  });

  it('стабільні між запусками', () => {
    expect(instantiatePregen('thief')).toEqual(instantiatePregen('thief'));
  });
});

describe('раси', () => {
  it('випадкові мишенята бувають усіх чотирьох рас, прегени — миші', async () => {
    const { KINS } = await import('../data/kin');
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) seen.add(generateMouse(createRng(`k${i}`)).mouse.kinId!);
    expect([...seen].sort()).toEqual([...KINS].sort());
    for (const p of PREGENS) expect(instantiatePregen(p.id).mouse.kinId).toBe('kin.mouse');
  });
});
