import { describe, expect, it } from 'vitest';
import { buryMouse, createCampaign, joinParty, newParty, partyWiped } from './campaign';
import { scaleFoes } from './combat';
import { generateWorld } from './worldgen';

const world = generateWorld({ seed: 'fallen', radius: 2 });
const base = () => createCampaign(world, { id: 'c', name: 't', mode: 'oracle', playerIds: ['a', 'b'] });

describe('загибель і нова група (с. 10, West Marches)', () => {
  it('загибле мишеня виходить із групи, гекс пам’ятає місце', () => {
    let c = { ...base(), partyHex: 3 };
    c = buryMouse(c, { id: 'a', name: 'Ада' });
    expect(c.playerIds).toEqual(['b']);
    expect(c.turnOrder).not.toContain('a');
    expect(c.fallen).toEqual([{ id: 'a', name: 'Ада', day: c.clock.day, hexN: 3 }]);
    expect(c.hexes[3].found?.at(-1)).toContain('Ада');
    expect(partyWiped(c)).toBe(false);
    expect(buryMouse(c, { id: 'a', name: 'Ада' })).toBe(c);
  });

  it('уся група загинула → нова вирушає з дому, світ лишається', () => {
    let c = buryMouse(buryMouse({ ...base(), partyHex: 5, currentSite: 'site.main' }, { id: 'a', name: 'Ада' }), { id: 'b', name: 'Брі' });
    expect(partyWiped(c)).toBe(true);
    const revealed = Object.values(c.hexes).filter((h) => h.state === 'revealed').length;
    c = newParty(c, ['n'], ['Новенька']);
    expect(partyWiped(c)).toBe(false);
    expect(c.partyHex).toBe(1);
    expect(c.currentSite).toBeNull();
    expect(c.playerIds).toEqual(['n']);
    expect(Object.values(c.hexes).filter((h) => h.state === 'revealed').length).toBe(revealed);
  });

  it('новачок приєднується без дублів', () => {
    const c = joinParty(joinParty(base(), ['n'], ['N']), ['n', 'b'], ['N', 'B']);
    expect(c.playerIds).toEqual(['a', 'b', 'n']);
  });
});

describe('вороги під розмір групи (без Майстра)', () => {
  it('соло — менше ворогів, група з 4+ — як у книзі, мінімум один', () => {
    expect(scaleFoes(6, 1)).toBe(2);
    expect(scaleFoes(3, 1)).toBe(1);
    expect(scaleFoes(1, 1)).toBe(1);
    expect(scaleFoes(6, 2)).toBe(3);
    expect(scaleFoes(6, 4)).toBe(6);
    expect(scaleFoes(6, 6)).toBe(6);
  });
});
