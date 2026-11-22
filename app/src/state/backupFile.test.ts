import { describe, expect, it } from 'vitest';
import { createCampaign } from '../core/campaign';
import { createRng } from '../core/rng';
import { generateHireling } from '../core/character';
import { generateWorld } from '../core/worldgen';
import { instantiatePregen } from '../data/pregens';
import { parseBackup, toBackup } from './backupFile';
import { toCampaignFile } from './campaignFile';

const hero = instantiatePregen('leader').mouse;
const helper = generateHireling(createRng('h'), 'hireling.torchbearer', hero.id);
const world = generateWorld({ seed: 'backup', radius: 2 });
const camp = createCampaign(world, { id: 'c-b', name: 'Пригода', mode: 'oracle', playerIds: [hero.id] });
const mice = { [hero.id]: hero, [helper.id]: helper };
const none = { campaigns: new Set<string>(), mice: new Set<string>() };

describe('резервна копія', () => {
  it('на чистому пристрої відновлює всі пригоди й мишенят', () => {
    const r = parseBackup(JSON.stringify(toBackup({ [camp.id]: camp }, mice)), none);
    expect(r.campaigns.map((c) => c.id)).toEqual(['c-b']);
    expect(r.campaigns[0].world).toEqual(world);
    expect(r.mice).toHaveLength(2);
    expect(r.skipped).toBe(0);
  });

  it('нічого не перезаписує: те, що вже є на пристрої, пропускає', () => {
    const r = parseBackup(JSON.stringify(toBackup({ [camp.id]: camp }, mice)), { campaigns: new Set(['c-b']), mice: new Set([hero.id]) });
    expect(r.campaigns).toHaveLength(0);
    expect(r.mice.map((m) => m.id)).toEqual([helper.id]);
    expect(r.skipped).toBe(2);
  });

  it('відкриває й файл однієї пригоди', () => {
    const r = parseBackup(JSON.stringify(toCampaignFile(camp, mice)), none);
    expect(r.campaigns[0].id).toBe('c-b');
    expect(r.mice).toHaveLength(2);
  });

  it('відмовляє чужим файлам', () => {
    expect(() => parseBackup('{"format":"other"}', none)).toThrow(/не резервна копія/);
    expect(() => parseBackup('не json', none)).toThrow(/не JSON/);
  });
});
