import { describe, expect, it } from 'vitest';
import type { Mouse } from './model';
import { addCondition, eatMeal, hasCondition } from './needs';

const mouse = (items: Mouse['items']): Mouse => ({ items } as unknown as Mouse);

describe('їжа й стани (с. 11)', () => {
  it('поїсти: спершу початий пайок, знімається Голодний', () => {
    const m = mouse([
      { uid: 'a', defId: 'food.cheese', usageMarked: 0, cell: null },
      { uid: 'b', defId: 'food.rations', usageMarked: 0, cell: null },
      { uid: 'c', defId: 'food.rations', usageMarked: 1, cell: null },
      { uid: 'h', defId: 'condition.hungry', usageMarked: 0, cell: null },
    ]);
    const r = eatMeal(m);
    expect(r.foodId).toBe('food.rations');
    expect(r.left).toBe(1);
    expect(r.mouse.items.find((i) => i.uid === 'c')!.usageMarked).toBe(2);
    expect(hasCondition(r.mouse, 'condition.hungry')).toBe(false);
  });

  it('остання витрата знищує пайок; без їжі нічого не змінюється', () => {
    const r = eatMeal(mouse([{ uid: 'c', defId: 'food.rations', usageMarked: 2, cell: null }]));
    expect(r.left).toBe(0);
    expect(r.mouse.items).toHaveLength(0);
    const none = eatMeal(mouse([]));
    expect(none.foodId).toBeNull();
  });

  it('стан не дублюється', () => {
    const m = addCondition(addCondition(mouse([]), 'condition.exhausted', '1'), 'condition.exhausted', '2');
    expect(m.items).toHaveLength(1);
  });
});
