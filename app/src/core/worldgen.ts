import {
  DIFFICULT_TYPES,
  FACTIONS,
  HEX_TYPE_D12,
  UNSETTLED_TYPES,
  INHABITANT_CREATURES,
  INHABITANT_FACTION,
  LANDMARK_COUNT,
  SAFE_DETAILS,
  SETTLE_TABLE,
  SITE_DETAILS,
  governanceRow,
  hexDetailId,
  landmarkId,
  servicesFor,
  type HexType,
  type Season,
  type Zone,
} from '../data/world';
import { roll, rollPick, type Pick } from './dice';
import { SETTLEMENT_KIN } from '../data/kin';
import { distance, key, neighbours, spiral, type NumberedHex } from './hex';
import type { Rng } from './rng';
import { createRng } from './rng';
import { bfs, generateSite, zoneEncounters, type AdventureSite, type Encounter } from './sitegen';

/**
 * Генерація світу згори вниз (SPEC 6.7): квест → головна локація → каркас →
 * поселення → заповнення → другорядні локації → кімнати → фракції → чутки →
 * зустрічі → перевірка. Кожен крок має власну гілку генератора.
 */

export interface HouseRules {
  settlementServices: boolean;
  dangerByDistance: boolean;
  terrainCoherence: boolean;
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  settlementServices: true,
  dangerByDistance: true,
  terrainCoherence: true,
};

export interface WorldOptions {
  seed: string;
  radius: 1 | 2 | 3 | 4;
  houseRules?: HouseRules;
  /** Гачок квесту (с. 25, 1–6), якщо гравці обрали тип квесту самі; інакше — кидок к6. */
  hook?: number;
}

export type HexRole = 'home' | 'mainSite' | 'sideSite' | 'settlement' | 'safe' | 'filler';

export interface WorldHex extends NumberedHex {
  zone: Zone;
  type: HexType;
  landmarkId: string;
  detailId: string;
  role: HexRole;
  difficult: boolean;
  settlement?: number; // індекс у world.settlements
  site?: string; // id локації
}

export interface Settlement {
  hexN: number;
  /** Хто тут живе (SPEC 1.4): за місцевістю гекса. */
  kinId: string;
  size: number;
  govId: string;
  inhabitantsId: string;
  featureIds: string[];
  industryIds: string[];
  eventId: string;
  nameIds: [string, string];
  tavern?: { aId: string; bId: string; dishId: string };
  services: string[];
  questGiver: boolean;
}

export interface Quest {
  hookId: string; // с. 25, к6
  /** Замовник: `quest.giver.*` (у старих світах — к66 `hook66.creature.*`). */
  creatureId: string;
  /** Деталь гачка, виведена з головної локації (`quest.relative|incident|component|harm|ancestor|storm.*`). */
  problemId: string;
  complicationId: string;
  mainSiteId: string;
}

export interface Faction {
  id: string;
  resources: number[]; // індекси ресурсів зі с. 31
  goal: number;
  progress: number;
  siteIds: string[];
}

export interface Rumour {
  n: number; // 1..6
  truth: 'true' | 'partial' | 'false';
  hexN: number;
  kind: 'site' | 'settlement' | 'landmark';
  structureId?: string;
  inhabitantsId?: string;
  seekingId?: string;
  settlement?: number;
  eventId?: string;
  detailId?: string;
}

export interface World {
  seed: string;
  radius: number;
  houseRules: HouseRules;
  hexes: WorldHex[];
  settlements: Settlement[];
  sites: AdventureSite[];
  factions: Faction[];
  quest: Quest;
  rumours: Rumour[];
  encounters: Partial<Record<Zone, Encounter[]>>;
  attempts: number;
}

// ── Каркас ────────────────────────────────────────────────────────────

const SIDE_SITES: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 3 };
const EXTRA_SETTLEMENTS: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 3 };

/** Зона за кільцем; на малих мапах зони стискаються (SPEC 6.7). */
export function zoneFor(ring: number, radius: number): Zone {
  if (ring === 0) return 'home';
  if (radius === 1) return 'borderland';
  if (radius === 2) return ring === 1 ? 'outskirts' : 'wilds';
  return ring === 1 ? 'outskirts' : ring === 2 ? 'borderland' : 'wilds';
}

const PICK_FOR_ZONE: Record<Zone, Pick> = { home: 'low', outskirts: 'low', borderland: 'normal', wilds: 'high' };

// ── Головна функція ───────────────────────────────────────────────────

export function generateWorld(opts: WorldOptions): World {
  const houseRules = opts.houseRules ?? DEFAULT_HOUSE_RULES;
  // Перевірка цілісності (крок 11): якщо світ не пройшов — нова спроба з тим самим зерном.
  for (let attempt = 0; attempt < 20; attempt++) {
    const rng = createRng(attempt === 0 ? opts.seed : `${opts.seed}#${attempt}`);
    const world = buildWorld(rng, opts.seed, opts.radius, houseRules, opts.hook);
    world.attempts = attempt + 1;
    if (checkWorld(world).length === 0) return world;
  }
  throw new Error('Не вдалося згенерувати цілісний світ за 20 спроб');
}

function buildWorld(rng: Rng, seed: string, radius: number, hr: HouseRules, chosenHook?: number): World {
  const pick = (z: Zone): Pick => (hr.dangerByDistance ? PICK_FOR_ZONE[z] : 'normal');
  const base = spiral(radius);
  const hexes: WorldHex[] = base.map((h) => ({
    ...h,
    zone: zoneFor(h.ring, radius),
    type: 'countryside',
    landmarkId: '',
    detailId: '',
    role: 'filler',
    difficult: false,
  }));
  const byN = (n: number) => hexes[n - 1];

  // 1. Квест
  // Гачок с. 25; замовник — житель дому; деталь заповнюється з головної локації (крок 9а),
  // щоб квест був однією історією, а не к66 × 3 незалежних рядків.
  const q = rng.fork('quest');
  // Кидок робимо завжди: обраний гачок не зсуває решту кидків квесту.
  const rolled = roll(q, 6);
  const hook = chosenHook && chosenHook >= 1 && chosenHook <= 6 ? chosenHook : rolled;
  const quest: Quest = {
    hookId: `hook.${hook}`,
    creatureId: giverFor(q, hook),
    problemId: '',
    complicationId: `quest.complication.${roll(q, QUEST_COMPLICATIONS)}`,
    mainSiteId: 'site.main',
  };

  // 3. Каркас: дім у центрі, головна локація на краю, другорядні — в різних напрямках.
  const sk = rng.fork('skeleton');
  const home = byN(1);
  home.role = 'home';
  const outer = hexes.filter((h) => h.ring === radius);
  const main = sk.pick(outer);
  main.role = 'mainSite';
  main.site = 'site.main';

  const taken = () => hexes.filter((h) => h.role !== 'filler');
  const farFromAll = (h: WorldHex, minDist: number, from: WorldHex[]) => from.every((o) => distance(h, o) >= minDist);
  const sideCount = SIDE_SITES[radius];
  for (let i = 0; i < sideCount; i++) {
    const free = hexes.filter((h) => h.role === 'filler' && h.ring >= 1);
    const spread = free.filter((h) => farFromAll(h, 2, taken().filter((t) => t.role !== 'home')));
    const h = sk.pick(spread.length ? spread : free);
    h.role = 'sideSite';
    h.site = `site.side.${i + 1}`;
  }
  const extraCount = EXTRA_SETTLEMENTS[radius];
  for (let i = 0; i < extraCount; i++) {
    const settled = hexes.filter((h) => h.role === 'home' || h.role === 'settlement');
    const free = hexes.filter((h) => h.role === 'filler' && farFromAll(h, 2, settled) && h.ring < radius);
    if (!free.length) break;
    // Поселення тяжіють до ближчих кілець.
    const weighted = free.flatMap((h) => Array(radius - h.ring + 1).fill(h) as WorldHex[]);
    sk.pick(weighted).role = 'settlement';
  }

  // 5. Заповнення: тип → орієнтир → деталь (у порядку спіралі, щоб сусіди вже були відомі).
  const fill = rng.fork('fill');
  const index = new Map(hexes.map((h) => [key(h), h]));
  for (const h of hexes) {
    h.type = rollType(fill, h, index, hr.terrainCoherence);
    if ((h.role === 'home' || h.role === 'settlement') && UNSETTLED_TYPES.has(h.type)) h.type = h.type === 'mountains' ? 'hills' : 'countryside';
    h.landmarkId = landmarkId(h.type, roll(fill, LANDMARK_COUNT));
    h.difficult = DIFFICULT_TYPES.has(h.type); // с. 21: струмки, пагорби, каміння — дві варти
    if (h.role === 'home' || h.role === 'settlement') h.detailId = hexDetailId(1, 0);
    else if (h.role === 'mainSite' || h.role === 'sideSite') h.detailId = fill.pick(SITE_DETAILS);
    else h.detailId = rollDetail(fill, pick(h.zone), h, hexes);
    if (h.role === 'filler' && h.detailId === 'hexdetail.1.0') h.role = 'settlement';
  }

  // Безпечні місця: жоден гекс не далі 2 від укриття.
  ensureShelter(rng.fork('shelter'), hexes);

  // 4. Поселення
  const st = rng.fork('settlements');
  const settlements: Settlement[] = [];
  for (const h of hexes.filter((x) => x.role === 'home' || x.role === 'settlement')) {
    const s = rollSettlement(st, h.role === 'home', hr.settlementServices);
    s.kinId = weightedPick(st.fork(`kin${h.n}`), SETTLEMENT_KIN[h.type]);
    s.hexN = h.n;
    h.settlement = settlements.length;
    settlements.push(s);
  }

  // 2, 6, 7. Локації з кімнатами. Мешканці головної локації — антагоністи квесту.
  const sitesRng = rng.fork('sites');
  const mainInhabitants = roll(sitesRng, 10);
  const antagonist = INHABITANT_FACTION[mainInhabitants];
  const rivals = sitesRng.shuffle(FACTIONS.filter((f) => f !== antagonist)).slice(0, radius >= 3 ? 2 : 1);
  const sites: AdventureSite[] = [];
  for (const h of hexes.filter((x) => x.site)) {
    const isMain = h.role === 'mainSite';
    sites.push(
      generateSite(sitesRng.fork(h.site!), {
        id: h.site!,
        hexN: h.n,
        main: isMain,
        zone: h.zone,
        dangerByDistance: hr.dangerByDistance,
        inhabitantsN: isMain ? mainInhabitants : undefined,
        rivalFaction: isMain ? rivals[0] : sitesRng.pick([antagonist, ...rivals]),
        large: radius >= 3,
      }),
    );
  }

  // 8. Фракції: антагоніст + 1–2 суперники; ресурси й ціль зі с. 31.
  const fr = rng.fork('factions');
  const factions: Faction[] = [antagonist, ...rivals].map((id) => ({
    id,
    resources: [0, 1, 2].filter(() => fr.next() < 0.8).slice(0, 3),
    goal: fr.int(0, 2),
    progress: 0,
    siteIds: sites.filter((s) => s.factions.includes(id)).map((s) => s.id),
  }));
  for (const f of factions) if (!f.resources.length) f.resources = [0];

  // Замовник квесту живе вдома.
  settlements[0].questGiver = true;

  // 9а. Деталь квесту — з таємниці й мешканців головної локації.
  const mainSite = sites.find((x) => x.main)!;
  quest.problemId = questDetailId(q, hook, mainSite);

  // 9. Чутки зі справжнього вмісту.
  const rumours = buildRumours(rng.fork('rumours'), hexes, sites, settlements);

  // 10. Зустрічі дикої місцевості — для кожної зони.
  const enc = rng.fork('encounters');
  const factionCreatures = factions.flatMap((f) => {
    const n = Object.entries(INHABITANT_FACTION).find(([, id]) => id === f.id)?.[0];
    return n ? INHABITANT_CREATURES[Number(n)] : [];
  });
  const encounters: World['encounters'] = {};
  for (const z of new Set(hexes.map((h) => h.zone))) {
    if (z !== 'home') encounters[z] = zoneEncounters(enc.fork(z), factionCreatures, pick(z));
  }

  return { seed, radius, houseRules: hr, hexes, settlements, sites, factions, quest, rumours, encounters, attempts: 1 };
}

/** Розміри таблиць квесту (тексти — у data/uk/prose.ts). */
const QUEST_GIVERS = 12;
const QUEST_COMPLICATIONS = 12;

/** Замовник: для розслідування — шляхтич, для закляття — чарівник, інакше житель дому. */
function giverFor(rng: Rng, hook: number): string {
  return hook === 2 ? 'quest.giver.noble' : hook === 3 ? 'quest.giver.wizard' : `quest.giver.${roll(rng, QUEST_GIVERS)}`;
}

/**
 * Квест старих світів (к66 × 3 незалежні рядки) → зв'язний квест із тим самим гачком,
 * виведений із головної локації. Детерміновано від зерна світу.
 */
export function upgradeQuest(w: World): Quest {
  if (!w.quest.creatureId.startsWith('hook66.')) return w.quest;
  const q = createRng(`${w.seed}/quest-v2`);
  const hook = Number(w.quest.hookId.split('.').pop()) || 1;
  const main = w.sites.find((s) => s.main)!;
  return {
    ...w.quest,
    creatureId: giverFor(q, hook),
    problemId: questDetailId(q, hook, main),
    complicationId: `quest.complication.${roll(q, QUEST_COMPLICATIONS)}`,
  };
}

function questDetailId(rng: Rng, hook: number, site: AdventureSite): string {
  switch (hook) {
    case 1:
      return `quest.relative.${roll(rng, 6)}`;
    case 2:
      return `quest.incident.${roll(rng, 6)}`;
    case 3:
      return `quest.component.${site.secretId.split('.').pop()}`;
    case 4:
      return `quest.harm.${site.inhabitantsN}`;
    case 5:
      return `quest.ancestor.${roll(rng, 6)}`;
    default:
      return `quest.storm.${roll(rng, 6)}`;
  }
}

// ── Заповнення ────────────────────────────────────────────────────────

/**
 * Зв'язність місцевості (домашнє правило): річка тече далі, гори тягнуть за собою
 * гори чи пагорби, болото тримається біля води, ліс росте масивами.
 */
function rollType(rng: Rng, h: WorldHex, index: Map<string, WorldHex>, coherent: boolean): HexType {
  if (coherent) {
    const known = neighbours(h)
      .map((n) => index.get(key(n)))
      .filter((n): n is WorldHex => !!n && !!n.landmarkId);
    const near = (t: HexType) => known.some((n) => n.type === t);
    // Ймовірності підібрані заміром на 30 мапах: ~25 % лук, ~25 % лісу, ~15 % річок, ~17 % пагорбів, по ~8 % боліт і гір.
    if (near('river') && rng.next() < 0.35) return 'river';
    if (near('mountains') && rng.next() < 0.4) return rng.next() < 0.35 ? 'mountains' : 'hills';
    if (near('hills') && rng.next() < 0.12) return 'hills';
    if ((near('swamp') || near('river')) && rng.next() < 0.1) return 'swamp';
    if (near('forest') && rng.next() < 0.2) return 'forest';
  }
  return HEX_TYPE_D12[roll(rng, 12) - 1];
}

/**
 * Деталь к6 + к8 (с. 27). к6 з перевагою/перешкодою за зоною (домашнє правило):
 * в околицях частіше поселення й мишачі житла, в диких землях — магія й руїни.
 * Нове поселення не ставимо ближче 2 гексів до іншого — перекидаємо к6.
 */
function rollDetail(rng: Rng, pick: Pick, h: WorldHex, hexes: WorldHex[]): string {
  for (let i = 0; i < 10; i++) {
    const d6 = rollPick(rng, 6, pick);
    if (d6 === 1) {
      // Поселення не з'являється поруч з іншим і не посеред річки, болота чи гір.
      const tooClose = hexes.some((o) => (o.role === 'home' || o.role === 'settlement') && distance(o, h) < 2);
      if (tooClose || UNSETTLED_TYPES.has(h.type)) continue;
    }
    return hexDetailId(d6, roll(rng, 8));
  }
  return hexDetailId(2, roll(rng, 8));
}

const isShelter = (h: WorldHex) => h.role === 'home' || h.role === 'settlement' || SAFE_DETAILS.has(h.detailId);
const SAFE_CONVERT = ['hexdetail.2.3', 'hexdetail.2.6', 'hexdetail.4.2', 'hexdetail.4.6'];

/** Жадібно перетворюємо гекси-заповнювачі на укриття, доки кожен гекс не ближче 2 від укриття. */
function ensureShelter(rng: Rng, hexes: WorldHex[]) {
  for (let guard = 0; guard < hexes.length; guard++) {
    const shelters = hexes.filter(isShelter);
    const uncovered = hexes.filter((h) => shelters.every((s) => distance(h, s) > 2));
    if (!uncovered.length) return;
    const candidates = hexes.filter((h) => h.role === 'filler');
    if (!candidates.length) return;
    let best = candidates[0];
    let bestScore = -1;
    for (const c of candidates) {
      const score = uncovered.filter((u) => distance(u, c) <= 2).length;
      if (score > bestScore) [best, bestScore] = [c, score];
    }
    best.detailId = rng.pick(SAFE_CONVERT);
    best.role = 'safe';
  }
}

// ── Поселення (с. 28–29) ──────────────────────────────────────────────

function weightedPick<T>(rng: Rng, options: [T, number][]): T {
  const total = options.reduce((a, [, w]) => a + w, 0);
  let r = rng.next() * total;
  for (const [v, w] of options) if ((r -= w) < 0) return v;
  return options[options.length - 1][0];
}

function rollSettlement(rng: Rng, isHome: boolean, services: boolean): Settlement {
  // Розмір: 2к6, менше; дім — не менше хутора (SPEC 6.7).
  let size = rollPick(rng, 6, 'low');
  if (isHome) size = Math.max(3, size);
  const two = size >= 5;
  const d20 = () => roll(rng, SETTLE_TABLE);
  const featureIds = [`settle.feature.${d20()}`, ...(two ? [`settle.feature.${d20()}`] : [])];
  const industryIds = [`settle.industry.${d20()}`, ...(two ? [`settle.industry.${d20()}`] : [])];
  const startCol = rng.next() < 0.5 ? 'A' : 'B';
  const endCol = rng.next() < 0.5 ? 'A' : 'B';
  return {
    hexN: 0,
    kinId: 'kin.mouse',
    size,
    govId: `settle.gov.${governanceRow(roll(rng, 6) + size)}`,
    inhabitantsId: `settle.inhabitants.${d20()}`,
    featureIds,
    industryIds,
    eventId: `settle.event.${d20()}`,
    nameIds: [`name.start${startCol}.${roll(rng, 12)}`, `name.end${endCol}.${roll(rng, 12)}`],
    tavern: size >= 3 ? { aId: `tavern.a.${roll(rng, 12)}`, bId: `tavern.b.${roll(rng, 12)}`, dishId: `tavern.dish.${roll(rng, 12)}` } : undefined,
    services: services ? servicesFor(size, featureIds) : [],
    questGiver: false,
  };
}

// ── Чутки (SPEC 6.7) ─────────────────────────────────────────────────

function buildRumours(rng: Rng, hexes: WorldHex[], sites: AdventureSite[], settlements: Settlement[]): Rumour[] {
  const main = sites.find((s) => s.main)!;
  const side = rng.shuffle(sites.filter((s) => !s.main));
  const siteRumour = (s: AdventureSite, n: number, truth: Rumour['truth']): Rumour => ({
    n,
    truth,
    hexN: s.hexN,
    kind: 'site',
    structureId: s.structureId,
    inhabitantsId: s.inhabitantsId,
    seekingId: s.seekingId,
  });

  const out: Rumour[] = [siteRumour(main, 1, 'true')];

  // 2–3: правдиві — другорядні локації, поселення з подією або цікаві орієнтири.
  const trueSources: (() => Rumour)[] = [
    ...side.map((s) => () => siteRumour(s, 0, 'true')),
    ...settlements.slice(1).map((st, i) => () => ({ n: 0, truth: 'true' as const, hexN: st.hexN, kind: 'settlement' as const, settlement: i + 1, eventId: st.eventId })),
    ...rng
      .shuffle(hexes.filter((h) => h.role === 'filler' || h.role === 'safe'))
      .slice(0, 2)
      .map((h) => () => ({ n: 0, truth: 'true' as const, hexN: h.n, kind: 'landmark' as const, detailId: h.detailId })),
  ];
  for (const n of [2, 3]) out.push({ ...trueSources[(n - 2) % trueSources.length](), n });

  // 4–5: частково правдиві — правильний гекс локації, хибні мешканці.
  // Спершу локації, про які ще немає правдивої чутки, щоб чутки не повторювались.
  const told = new Set(out.map((r) => r.hexN));
  const untold = sites.filter((s) => !told.has(s.hexN));
  const partialPool = [...untold, ...sites.filter((s) => told.has(s.hexN) && s.hexN !== main.hexN), main];
  for (const n of [4, 5]) {
    const s = partialPool[(n - 4) % partialPool.length] ?? rng.pick(sites);
    let wrong = rng.int(1, 10);
    if (wrong === s.inhabitantsN) wrong = (wrong % 10) + 1;
    out.push({ ...siteRumour(s, n, 'partial'), inhabitantsId: `site.inhabitants.${wrong}` });
  }

  // 6: хибна — гекс, де нічого такого немає.
  const empty = hexes.filter((h) => h.role === 'filler');
  const target = empty.length ? rng.pick(empty) : hexes[hexes.length - 1];
  out.push({
    n: 6,
    truth: 'false',
    hexN: target.n,
    kind: 'site',
    structureId: `site.structure.${roll(rng, 20)}`,
    inhabitantsId: `site.inhabitants.${roll(rng, 10)}`,
    seekingId: `site.seeking.${roll(rng, 8)}`,
  });
  return out;
}

// ── Перевірка цілісності (крок 11) ───────────────────────────────────

export function checkWorld(w: World): string[] {
  const problems: string[] = [];
  const shelters = w.hexes.filter(isShelter);
  for (const h of w.hexes) {
    if (!shelters.some((s) => distance(h, s) <= 2)) problems.push(`гекс ${h.n} далі 2 від укриття`);
  }
  const main = w.sites.find((s) => s.main);
  if (!main) problems.push('немає головної локації');
  else if (w.hexes[main.hexN - 1].ring !== w.radius) problems.push('головна локація не на краю мапи');
  if (!w.rumours.some((r) => r.truth === 'true' && r.hexN === main?.hexN)) problems.push('немає правдивої чутки про головну локацію');
  if (w.rumours.length !== 6) problems.push('чуток не 6');
  if (!w.settlements[0]?.questGiver || w.settlements[0].hexN !== 1) problems.push('немає замовника квесту вдома');
  if (w.settlements[0] && w.settlements[0].size < 3) problems.push('дім менший за хутір');
  for (const s of w.sites) {
    if (s.rooms.length < 5) problems.push(`${s.id}: менше 5 кімнат`);
    if (new Set(s.factions).size < 2) problems.push(`${s.id}: менше двох фракцій`);
    const adj = new Map<number, Set<number>>();
    for (const l of s.links) {
      if (!adj.has(l.a)) adj.set(l.a, new Set());
      if (!adj.has(l.b)) adj.set(l.b, new Set());
      adj.get(l.a)!.add(l.b);
      adj.get(l.b)!.add(l.a);
    }
    if (bfs(adj, 0).size !== s.rooms.length) problems.push(`${s.id}: не всі кімнати досяжні`);
    if (!s.rooms.some((r) => r.treasure.length)) problems.push(`${s.id}: без скарбу`);
  }
  // Поселення не ближче 2 одне до одного.
  const settled = w.settlements.map((s) => w.hexes[s.hexN - 1]);
  for (let i = 0; i < settled.length; i++)
    for (let j = i + 1; j < settled.length; j++)
      if (distance(settled[i], settled[j]) < 2) problems.push(`поселення ${settled[i].n} і ${settled[j].n} поруч`);
  return problems;
}

export type { Season };
