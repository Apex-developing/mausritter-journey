import { describe, expect, it } from 'vitest';
import { instantiatePregen } from '../data/pregens';
import { addItem, isEncumbered, markItem, moveItem, removeItem, setStat, unmarkItem } from './mouseOps';

const leader = () => instantiatePregen('leader').mouse;

describe('операції над мишеням', () => {
  it('додає предмет у бажану вільну клітинку', () => {
    const m = addItem(leader(), 'gear.chalk', 'x', { col: 4, row: 1 });
    expect(m.items.find((i) => i.uid === 'x')?.cell).toEqual({ col: 4, row: 1 });
  });

  it('коли сітка повна — предмет поза сіткою і мишеня перевантажене', () => {
    let m = leader();
    for (let i = 0; i < 12; i++) m = addItem(m, 'gear.chalk', `c${i}`);
    expect(isEncumbered(m)).toBe(true);
    expect(m.items.filter((i) => i.cell === null).length).toBeGreaterThan(0);
  });

  it('не переміщує на зайняту клітинку і не змінює оригінал', () => {
    const m = leader();
    const sword = m.items.find((i) => i.defId === 'weapon.sword')!;
    const torches = m.items.find((i) => i.defId === 'light.torches')!;
    expect(moveItem(m, sword.uid, torches.cell)).toBeNull();
    const moved = moveItem(m, sword.uid, { col: 4, row: 1 })!;
    expect(moved.items.find((i) => i.uid === sword.uid)?.cell).toEqual({ col: 4, row: 1 });
    expect(m.items.find((i) => i.uid === sword.uid)?.cell).toEqual({ col: 0, row: 0 });
  });

  it('смолоскипи згорають після трьох позначок', () => {
    let m = leader();
    const uid = m.items.find((i) => i.defId === 'light.torches')!.uid;
    for (let i = 0; i < 2; i++) m = markItem(m, uid)!.mouse;
    const last = markItem(m, uid)!;
    expect(last.result.destroyed).toBe(true);
    expect(last.mouse.items.some((i) => i.uid === uid)).toBe(false);
  });

  it('зняти позначку і видалити', () => {
    let m = leader();
    const uid = m.items.find((i) => i.defId === 'weapon.sword')!.uid;
    m = markItem(m, uid)!.mouse;
    m = unmarkItem(m, uid);
    expect(m.items.find((i) => i.uid === uid)?.usageMarked).toBe(0);
    expect(removeItem(m, uid).items.some((i) => i.uid === uid)).toBe(false);
  });

  it('поточне значення атрибута в межах 0..макс', () => {
    const m = leader();
    expect(setStat(m, 'hp', 'current', 99).hp.current).toBe(6);
    expect(setStat(m, 'hp', 'current', -3).hp.current).toBe(0);
    expect(setStat(m, 'str', 'max', 4).str).toEqual({ max: 4, current: 4 });
  });
});
