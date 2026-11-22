import { describe, expect, it } from 'vitest';
import { createCampaign } from '../core/campaign';
import { generateHireling } from '../core/character';
import { createRng } from '../core/rng';
import { generateWorld } from '../core/worldgen';
import { instantiatePregen } from '../data/pregens';
import { parseCampaignFile, toCampaignFile } from './campaignFile';

const hero = instantiatePregen('leader').mouse;
const helper = generateHireling(createRng('h'), 'hireling.torchbearer', hero.id);
const world = generateWorld({ seed: 'file', radius: 2 });
const camp = createCampaign(world, { id: 'c-file', name: 'Пригода', mode: 'oracle', playerIds: [hero.id] });
const mice = { [hero.id]: hero, [helper.id]: helper };

describe('файл пригоди', () => {
  it('зберігає кампанію з мишенятами й найманцями і відкриває без змін на чистому пристрої', () => {
    const text = JSON.stringify(toCampaignFile(camp, mice));
    const back = parseCampaignFile(text, { campaigns: new Set(), mice: new Set() });
    expect(back.campaign.id).toBe('c-file');
    expect(back.campaign.world).toEqual(world);
    expect(back.mice.map((m) => m.id).sort()).toEqual([hero.id, helper.id].sort());
  });

  it('якщо пригода й мишенята вже є — відкриває копію з новими id і зв’язками', () => {
    const text = JSON.stringify(toCampaignFile(camp, mice));
    const back = parseCampaignFile(text, { campaigns: new Set(['c-file']), mice: new Set([hero.id, helper.id]) });
    expect(back.campaign.id).not.toBe('c-file');
    expect(back.campaign.name).toContain('копія');
    const newHero = back.mice.find((m) => m.kind === 'player')!;
    const newHelper = back.mice.find((m) => m.kind === 'hireling')!;
    expect(newHero.id).not.toBe(hero.id);
    expect(back.campaign.playerIds).toEqual([newHero.id]);
    expect(back.campaign.turnOrder).toContain(newHero.id);
    expect(newHelper.employerId).toBe(newHero.id);
  });

  it('чужий файл відхиляється зрозуміло', () => {
    expect(() => parseCampaignFile('{"a":1}', { campaigns: new Set(), mice: new Set() })).toThrow(/не файл пригоди/);
  });
});
