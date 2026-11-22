import { describe, expect, it } from 'vitest';
import { createCampaign, enterSite, patchHex, type Campaign } from '../../core/campaign';
import { generateMouse } from '../../core/character';
import { distance } from '../../core/hex';
import type { Mouse } from '../../core/model';
import { createRng } from '../../core/rng';
import { generateWorld } from '../../core/worldgen';
import { nextStep } from './nextStep';
import { exits, hexesWord } from './travel';

const world = generateWorld({ seed: 'next-step', radius: 3 });
const mouse: Mouse = { ...generateMouse(createRng('m')).mouse, id: 'm1' };
const healthy: Mouse = { ...mouse, hp: { current: mouse.hp.max, max: mouse.hp.max } };
const mice = { m1: healthy };
const base = (): Campaign => ({ ...createCampaign(world, { id: 'c', name: 'Т', mode: 'oracle' }), playerIds: ['m1'] });
/** Орієнтир дому вже досліджено — щоб дійти до наступних порад. */
const explored = (c: Campaign) => patchHex(c, c.partyHex, { explored: ['landmark'] });

describe('«Що далі?»', () => {
  it('з Майстром, у бою й у локації порад немає', () => {
    expect(nextStep({ ...base(), mode: 'gm', gmView: false }, mice)).toBeNull();
    expect(nextStep({ ...base(), gmView: true }, mice)).toBeNull();
    const site = world.sites[0];
    expect(nextStep(enterSite(base(), site.id, site.entrances[0]), mice)).toBeNull();
  });

  it('спершу потреби групи: рани, тоді їжа ввечері', () => {
    const hurt = { m1: { ...healthy, hp: { current: 1, max: Math.max(2, healthy.hp.max) } } };
    expect(nextStep(base(), hurt)?.action).toBe('camp');
    const evening: Campaign = { ...explored(base()), clock: { ...base().clock, watch: 2, ateToday: false } };
    expect(nextStep(evening, mice)?.text).toMatch(/не їли/);
    expect(nextStep({ ...evening, clock: { ...evening.clock, ateToday: true } }, mice)?.text).not.toMatch(/не їли/);
  });

  it('недосліджений орієнтир під ногами — дослідити тут', () => {
    expect(nextStep(base(), mice)?.action).toBe('here');
  });

  it('у поселенні без чуток — порозпитувати', () => {
    expect(nextStep({ ...explored(base()), rumoursHeard: [] }, mice)?.action).toBe('rumours');
  });

  it('далі — до найближчого відомого гекса, на старті це квест', () => {
    const c = { ...explored(base()), rumoursHeard: [1] };
    const main = world.sites.find((x) => x.main)!;
    const h = nextStep(c, mice)!;
    expect(h.action).toBe('travel');
    expect(h.text).toContain(`гекса ${main.hexN}`);
    expect(h.text).toContain(hexesWord(distance(world.hexes[main.hexN - 1], world.hexes[0])));
  });
});

describe('подорож', () => {
  it('шість виходів компаса; з дому всі на мапі, з краю частина — за межею', () => {
    const c = base();
    expect(exits(c).map((e) => e.dir)).toEqual(['nw', 'n', 'ne', 'sw', 's', 'se']);
    expect(exits(c).every((e) => e.hex && distance(e.hex, world.hexes[0]) === 1)).toBe(true);
    const edge = world.hexes.find((h) => h.ring === 3)!;
    expect(exits({ ...c, partyHex: edge.n }).some((e) => e.hex === null)).toBe(true);
  });

  it('відмінки гексів', () => {
    expect([1, 2, 5, 11, 12, 21, 22, 25].map(hexesWord)).toEqual(['1 гекс', '2 гекси', '5 гексів', '11 гексів', '12 гексів', '21 гекс', '22 гекси', '25 гексів']);
  });
});
