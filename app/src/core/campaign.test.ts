import { describe, expect, it } from 'vitest';
import { CAMPAIGN_SCHEMA, createCampaign, enterSite, hearRumour, moveParty, moveToRoom, rerollHex, searchSecrets } from './campaign';
import { neighbours, key } from './hex';
import { createRng } from './rng';
import { generateWorld } from './worldgen';

const world = generateWorld({ seed: 'campaign-test', radius: 3 });
const fresh = (mode: 'oracle' | 'gm' = 'oracle') => createCampaign(world, { id: 'c1', name: 'Тест', mode });

describe('кампанія', () => {
  it('старт: дім відкритий, головна локація відома з чутки', () => {
    const c = fresh();
    expect(c.hexes[1].state).toBe('revealed');
    const mainHex = world.sites.find((s) => s.main)!.hexN;
    expect(c.hexes[mainHex].state).toBe('known');
    expect(c.gmView).toBe(false);
    expect(fresh('gm').gmView).toBe(true);
  });

  it('група ходить лише в сусідні гекси й відкриває їх', () => {
    const c = fresh();
    const near = world.hexes.find((h) => h.ring === 1)!;
    const res = moveParty(c, near.n);
    expect('campaign' in res && res.campaign.hexes[near.n].state).toBe('revealed');
    const far = world.hexes.find((h) => h.ring === 3)!;
    expect(moveParty(c, far.n)).toEqual({ error: 'not-adjacent' });
  });

  it('складна місцевість коштує дві варти', () => {
    const river = world.hexes.find((h) => h.difficult && h.ring === 1);
    if (!river) return; // у цьому світі біля дому немає річки
    const res = moveParty(fresh(), river.n);
    expect('watches' in res && res.watches).toBe(2);
  });

  it('у режимі Майстра групу можна переставити куди завгодно', () => {
    const far = world.hexes.find((h) => h.ring === 3)!;
    expect('campaign' in moveParty(fresh('gm'), far.n)).toBe(true);
  });

  it('чутка робить гекс відомим, але не відкритим', () => {
    const r = world.rumours[5];
    const c = hearRumour(fresh(), 6);
    expect(c.hexes[r.hexN].state === 'known' || r.hexN === 1).toBe(true);
    expect(c.rumoursHeard).toContain(6);
  });

  it('перекидання змінює лише звичайні гекси', () => {
    const filler = world.hexes.find((h) => h.role === 'filler')!;
    const c = rerollHex(fresh(), filler.n, createRng('re'))!;
    expect(c).not.toBeNull();
    expect(rerollHex(fresh(), 1, createRng('re'))).toBeNull();
  });

  it('локація: вхід, сусідні кімнати, зустріч кожні 3 ходи, таємні проходи', () => {
    const site = world.sites.find((s) => s.main)!;
    let c = enterSite(fresh(), site.id, site.entrances[0]);
    expect(c.sites[site.id].rooms[site.entrances[0]].state).toBe('revealed');
    const next = site.links.find((l) => !l.secret && (l.a === site.entrances[0] || l.b === site.entrances[0]))!;
    const to = next.a === site.entrances[0] ? next.b : next.a;
    const far = site.rooms.find((r) => !site.links.some((l) => (l.a === r.i && l.b === site.entrances[0]) || (l.b === r.i && l.a === site.entrances[0])) && r.i !== site.entrances[0])!;
    expect(moveToRoom(c, site.id, far.i)).toEqual({ error: 'not-adjacent' });
    let checks = 0;
    for (let t = 0; t < 6; t++) {
      const res = moveToRoom(c, site.id, t % 2 === 0 ? to : site.entrances[0]);
      if ('campaign' in res) {
        c = res.campaign;
        if (res.encounterCheck) checks++;
      }
    }
    expect(checks).toBe(2);
    const { found } = searchSecrets(c, site.id);
    expect(found).toBeGreaterThanOrEqual(0);
  });

  it('сусіди з hex.ts узгоджені з картою світу', () => {
    const keys = new Set(world.hexes.map(key));
    expect(neighbours(world.hexes[0]).every((n) => keys.has(key(n)))).toBe(true);
  });
});

describe('кампанія: годинник і міграція', () => {
  it('стара кампанія (схема 1) отримує групу, годинник і налаштування', async () => {
    const { migrateCampaign } = await import('./campaign');
    const old = { ...fresh(), schemaVersion: 1 } as Record<string, unknown>;
    for (const k of ['playerIds', 'external', 'turnOrder', 'activeTurn', 'combat', 'clock', 'lit', 'settings']) delete old[k];
    const c = migrateCampaign(old, 1);
    expect(c.schemaVersion).toBe(CAMPAIGN_SCHEMA);
    expect(c.clock.day).toBe(1);
    expect(c.settings.dice).toBe('app');
    expect(c.turnOrder).toEqual([]);
  });

  it('подорож забирає варти; соло отримує безкоштовний пошук найманців', async () => {
    const { travelTime } = await import('./campaign');
    const c = createCampaign(world, { id: 'x', name: 'x', mode: 'oracle', playerIds: ['m1'] });
    expect(c.freeHireSearch).toBe(true);
    const { campaign } = travelTime(c, 2, createRng('t'));
    expect(campaign.clock.watch).toBe(2);
  });
});

describe('сетинг без людей', () => {
  it('старе «людське місто» стає пагорбами з тим самим номером орієнтира', async () => {
    const { migrateCampaign } = await import('./campaign');
    const c = fresh();
    const old = {
      ...c,
      schemaVersion: 2,
      world: { ...c.world, hexes: c.world.hexes.map((h, i) => (i === 3 ? { ...h, type: 'humanTown', landmarkId: 'landmark.humanTown.7' } : h)) },
    };
    const m = migrateCampaign(old, 2);
    expect(m.world.hexes[3].type).toBe('hills');
    expect(m.world.hexes[3].landmarkId).toBe('landmark.hills.7');
  });
});

describe('локація: шлях через відкриті кімнати', () => {
  it('до дверей біля іншої відкритої кімнати — через неї, кожен крок окремо', async () => {
    const { enterSite, pathToRoom, moveToRoom } = await import('./campaign');
    const site = world.sites.find((s) => s.main)!;
    const e = site.entrances[0];
    let c = enterSite(fresh(), site.id, e);
    const firstLink = site.links.find((l) => !l.secret && (l.a === e || l.b === e))!;
    const a = firstLink.a === e ? firstLink.b : firstLink.a;
    const second = site.links.find((l) => !l.secret && (l.a === e || l.b === e) && l !== firstLink);
    const res = moveToRoom(c, site.id, a);
    if (!('campaign' in res)) throw new Error('немає проходу');
    c = res.campaign;
    if (second) {
      const b = second.a === e ? second.b : second.a;
      expect(pathToRoom(c, site.id, b)).toEqual([e, b]); // назад до входу, потім у нові двері
    }
    expect(pathToRoom(c, site.id, a)).toEqual([]);
  });
});
