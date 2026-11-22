import { describe, expect, it } from 'vitest';
import { completeQuest, createCampaign, enterSite, log, playOn, type Campaign, type LogEntry } from '../../core/campaign';
import { generateMouse } from '../../core/character';
import type { Mouse } from '../../core/model';
import type { Watch } from '../../core/clock';
import { createRng } from '../../core/rng';
import { generateWorld } from '../../core/worldgen';
import { adventureStats, journalDays, logKind, storyMoments } from './journalLog';
import { nextStep } from './nextStep';
import { plural } from './travel';

const world = generateWorld({ seed: 'journal', radius: 2 });
const base = (): Campaign => ({ ...createCampaign(world, { id: 'c', name: 'Т', mode: 'oracle' }), playerIds: ['m1'] });
const at = (c: Campaign, day: number, watch: Watch): Campaign => ({ ...c, clock: { ...c.clock, day, watch } });
const entry = (text: string): LogEntry => ({ at: '', text });

describe('журнал-оповідь', () => {
  it('старі записи без типу впізнаються за текстом', () => {
    expect(logKind(entry('Група перейшла до гекса 3.'))).toBe('travel');
    expect(logKind(entry('Бій: щури.'))).toBe('fight');
    expect(logKind(entry('Дослідили «Старий пень» (к6 = 4).'))).toBe('find');
    expect(logKind(entry('Пип загинуло.'))).toBe('story');
    expect(logKind(entry('Настав день 2.'))).toBe('time');
    expect(logKind(entry('к20 = 7'))).toBe('roll');
    expect(logKind({ ...entry('будь-що'), kind: 'camp' })).toBe('camp');
  });

  it('дні йдуть від початку, варта позначена там, де змінилася', () => {
    let c = base();
    c = log(at(c, 1, 0), 'Група перейшла до гекса 2.', 'travel');
    c = log(at(c, 1, 0), 'к20 = 3', 'roll');
    c = log(at(c, 1, 2), 'Група поїла: зерно.', 'camp');
    c = log(at(c, 2, 0), 'Настав день 2.', 'time');
    const days = journalDays(c.log, { filter: 'all', gm: false });
    expect(days.map((d) => d.day)).toEqual([1, 2]);
    expect(days[0].lines.map((l) => l.watch)).toEqual([0, undefined, undefined, 2]);
    expect(days[1].lines[0].watch).toBe(0);
  });

  it('фільтр лишає свій тип і поворотні миті; потаємне — лише Майстрові', () => {
    let c = base();
    c = log(c, 'Бій: ласка.', 'fight');
    c = log(c, 'к20 = 3', 'roll', true);
    const fights = journalDays(c.log, { filter: 'fight', gm: false }).flatMap((d) => d.lines.map((l) => l.kind));
    expect(fights).toEqual(['story', 'fight']);
    const all = (gm: boolean) => journalDays(c.log, { filter: 'all', gm }).flatMap((d) => d.lines).length;
    expect(all(true)).toBe(all(false) + 1);
  });

  it('журнал тримає довгу історію', () => {
    let c = base();
    for (let i = 0; i < 400; i++) c = log(c, `к6 = ${i}`, 'roll');
    expect(c.log.length).toBe(401);
  });
});

describe('фінал', () => {
  const mice: Record<string, Mouse> = { m1: { ...generateMouse(createRng('m')).mouse, id: 'm1' } };
  mice.m1 = { ...mice.m1, hp: { current: mice.m1.hp.max, max: mice.m1.hp.max } };
  const main = world.sites.find((x) => x.main)!;
  const home = world.settlements.find((x) => x.questGiver)!;

  it('після головної локації «Що далі?» веде до замовника, а вдома — звітувати', () => {
    let c = enterSite(base(), main.id, main.entrances[0]);
    c = { ...c, currentSite: null, partyHex: main.hexN, hexes: { ...c.hexes, [main.hexN]: { ...c.hexes[main.hexN], explored: ['landmark'] } } };
    expect(nextStep(c, mice)?.text).toContain(`гекс ${home.hexN}`);
    // Удома звіт важливіший за недосліджений орієнтир.
    expect(nextStep({ ...c, partyHex: home.hexN }, mice)?.label).toBe('Звітувати');
  });

  it('квест виконано — фінал з підсумком; грати далі знімає фінал', () => {
    const c = completeQuest(at(base(), 5, 1));
    expect(c.ended).toMatchObject({ outcome: 'quest', day: 5 });
    expect(storyMoments(c).at(-1)?.text).toMatch(/Квест виконано/);
    expect(adventureStats(c).days).toBe(5);
    expect(playOn(c).ended).toBeUndefined();
  });

  it('множина для підсумків', () => {
    expect([1, 3, 5, 21].map((n) => plural(n, 'день', 'дні', 'днів'))).toEqual(['1 день', '3 дні', '5 днів', '21 день']);
  });
});
