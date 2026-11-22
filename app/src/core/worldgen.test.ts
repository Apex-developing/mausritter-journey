import { describe, expect, it } from 'vitest';
import { CREATURE_TEXT, FACTION_TEXT, WORLD_TEXT } from '../data/uk/world';
import { distance } from './hex';
import { checkWorld, generateWorld, zoneFor, type World } from './worldgen';

/** Усі ідентифікатори рядків у світі мають текст — інакше на екрані буде «site.ruin.13». */
function missingTexts(w: World): string[] {
  const ids: string[] = [];
  const add = (id?: string) => id && ids.push(id);
  for (const h of w.hexes) [h.type, h.landmarkId, h.detailId].forEach(add);
  for (const s of w.settlements) {
    [s.govId, s.inhabitantsId, s.eventId, ...s.featureIds, ...s.industryIds, ...s.nameIds, ...s.services].forEach(add);
    if (s.tavern) [s.tavern.aId, s.tavern.bId, s.tavern.dishId].forEach(add);
  }
  for (const s of w.sites) {
    [s.structureId, s.ruinId, s.inhabitantsId, s.seekingId, s.secretId].forEach(add);
    for (const r of s.rooms) add(r.contentId);
    for (const e of s.encounters) add(e.activityId);
  }
  [w.quest.hookId, w.quest.creatureId, w.quest.problemId, w.quest.complicationId].forEach(add);
  for (const r of w.rumours) [r.structureId, r.inhabitantsId, r.seekingId, r.eventId, r.detailId].forEach(add);
  const missing = ids.filter((id) => !WORLD_TEXT[id]);
  for (const f of w.factions) if (!FACTION_TEXT[f.id]) missing.push(f.id);
  const creatures = [
    ...w.sites.flatMap((s) => [...s.encounters.map((e) => e.creatureId), ...s.rooms.flatMap((r) => (r.creature ? [r.creature.creatureId] : []))]),
    ...Object.values(w.encounters).flatMap((list) => list!.map((e) => e.creatureId)),
  ];
  for (const c of creatures) if (!CREATURE_TEXT[c]) missing.push(c);
  return missing;
}

describe('генерація світу', () => {
  it('одне зерно — той самий світ', () => {
    expect(generateWorld({ seed: 'west-marches', radius: 3 })).toEqual(generateWorld({ seed: 'west-marches', radius: 3 }));
  });

  it('20 випадкових мап на 37 гексів проходять перевірку і мають усі тексти', () => {
    let attempts = 0;
    for (let i = 0; i < 20; i++) {
      const w = generateWorld({ seed: `map-${i}`, radius: 3 });
      expect(checkWorld(w)).toEqual([]);
      expect(missingTexts(w)).toEqual([]);
      attempts += w.attempts;
    }
    // Перекидання — виняток, а не норма.
    expect(attempts).toBeLessThan(30);
  });

  it('усі розміри мап: 7, 19, 37, 61 гексів', () => {
    for (const radius of [1, 2, 3, 4] as const) {
      for (let i = 0; i < 5; i++) {
        const w = generateWorld({ seed: `r${radius}-${i}`, radius });
        expect(checkWorld(w)).toEqual([]);
        expect(w.hexes).toHaveLength([7, 19, 37, 61][radius - 1]);
      }
    }
  });

  it('каркас: дім-хутір у центрі, головна локація на краю, другорядні не впритул', () => {
    const w = generateWorld({ seed: 'skeleton', radius: 3 });
    expect(w.hexes[0].role).toBe('home');
    expect(w.settlements[0].size).toBeGreaterThanOrEqual(3);
    expect(w.settlements[0].services).toContain('service.shop');
    const main = w.hexes.find((h) => h.role === 'mainSite')!;
    expect(main.ring).toBe(3);
    expect(w.sites.filter((s) => !s.main)).toHaveLength(3);
    expect(w.sites.find((s) => s.main)!.rooms.length).toBeGreaterThanOrEqual(8);
  });

  it('чутки: 3 правдиві (одна про головну), 2 частково, 1 хибна на порожньому гексі', () => {
    const w = generateWorld({ seed: 'rumours', radius: 3 });
    expect(w.rumours.map((r) => r.truth)).toEqual(['true', 'true', 'true', 'partial', 'partial', 'false']);
    const mainHex = w.sites.find((s) => s.main)!.hexN;
    expect(w.rumours[0].hexN).toBe(mainHex);
    const falseHex = w.hexes[w.rumours[5].hexN - 1];
    expect(falseHex.site).toBeUndefined();
  });

  it('зони стискаються на малих мапах', () => {
    expect(zoneFor(1, 1)).toBe('borderland');
    expect(zoneFor(2, 2)).toBe('wilds');
    expect([1, 2, 3, 4].map((r) => zoneFor(r, 4))).toEqual(['outskirts', 'borderland', 'wilds', 'wilds']);
  });

  it('у диких землях скарбів більше, ніж без домашнього правила', () => {
    let withRule = 0;
    let without = 0;
    for (let i = 0; i < 10; i++) {
      const count = (w: World) =>
        w.sites.reduce((s, site) => s + site.rooms.reduce((a, r) => a + r.treasure.length, 0), 0);
      withRule += count(generateWorld({ seed: `t${i}`, radius: 3 }));
      without += count(
        generateWorld({ seed: `t${i}`, radius: 3, houseRules: { settlementServices: true, dangerByDistance: false, terrainCoherence: true } }),
      );
    }
    expect(withRule).toBeGreaterThan(without);
  });

  it('без домашнього правила послуг поселення не мають послуг', () => {
    const w = generateWorld({ seed: 'plain', radius: 2, houseRules: { settlementServices: false, dangerByDistance: false, terrainCoherence: false } });
    expect(w.settlements.every((s) => s.services.length === 0)).toBe(true);
  });

  it('поселення ніколи не стоять поруч', () => {
    for (let i = 0; i < 20; i++) {
      const w = generateWorld({ seed: `s${i}`, radius: 4 });
      const hs = w.settlements.map((s) => w.hexes[s.hexN - 1]);
      for (let a = 0; a < hs.length; a++) for (let b = a + 1; b < hs.length; b++) expect(distance(hs[a], hs[b])).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('назви українською', () => {
  it('прикметник узгоджується з родом іменника', async () => {
    const { agree } = await import('../data/uk/world');
    expect(agree('Совиний', 'згарище')).toBe('Совине згарище');
    expect(agree('Дружній', 'Бджола')).toBe('Дружня Бджола');
    expect(agree('Дубовий', 'ятка')).toBe('Дубова ятка');
    expect(agree('Кам’яний', 'ворота')).toBe('Кам’яні ворота');
    expect(agree('Чорний', 'кущ')).toBe('Чорний кущ');
  });
});

describe('класичне звіряче фентезі', () => {
  it('на великих мапах трапляються всі шість типів місцевості, людських міст немає', async () => {
    const { HEX_TYPES } = await import('../data/world');
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) for (const h of generateWorld({ seed: `types${i}`, radius: 4 }).hexes) seen.add(h.type);
    expect([...seen].sort()).toEqual([...HEX_TYPES].sort());
  });

  it('поселення не стоять посеред річки, болота чи гір і мають расу за місцевістю', async () => {
    const { UNSETTLED_TYPES } = await import('../data/world');
    const { SETTLEMENT_KIN } = await import('../data/kin');
    for (let i = 0; i < 20; i++) {
      const w = generateWorld({ seed: `kin${i}`, radius: 3 });
      for (const st of w.settlements) {
        const hex = w.hexes[st.hexN - 1];
        expect(UNSETTLED_TYPES.has(hex.type)).toBe(false);
        expect(SETTLEMENT_KIN[hex.type].map(([k]) => k)).toContain(st.kinId);
      }
    }
  });

  it('пагорби, гори, болото й річка — складна місцевість (с. 21)', () => {
    const w = generateWorld({ seed: 'difficult', radius: 4 });
    for (const h of w.hexes) expect(h.difficult).toBe(['river', 'hills', 'mountains', 'swamp'].includes(h.type));
  });
});

describe('квест старих світів', () => {
  it('к66 × 3 → зв’язний квест із тим самим гачком; детерміновано', async () => {
    const { upgradeQuest } = await import('./worldgen');
    const w = generateWorld({ seed: 'legacy', radius: 3 });
    const old = { ...w, quest: { ...w.quest, creatureId: 'hook66.creature.19', problemId: 'hook66.problem.18', complicationId: 'hook66.complication.13' } };
    const q = upgradeQuest(old);
    expect(q.hookId).toBe(w.quest.hookId);
    expect(q.creatureId).toMatch(/^quest\.giver\./);
    expect(q.problemId).toMatch(/^quest\./);
    expect(WORLD_TEXT[q.problemId]).toBeTruthy();
    expect(upgradeQuest(old)).toEqual(q);
    expect(upgradeQuest(w)).toBe(w.quest);
  });
});

describe('обраний тип квесту', () => {
  it('гачок задається гравцями, решта світу — та сама, що й з кидком', () => {
    const free = generateWorld({ seed: 'hook-pick', radius: 2 });
    for (let h = 1; h <= 6; h++) {
      const w = generateWorld({ seed: 'hook-pick', radius: 2, hook: h });
      expect(w.quest.hookId).toBe(`hook.${h}`);
      expect(WORLD_TEXT[w.quest.problemId]).toBeTruthy();
      expect(w.hexes).toEqual(free.hexes);
    }
  });
});
