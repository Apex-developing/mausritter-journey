import { LANDMARK_COUNT, hexDetailId, landmarkId, type Season } from '../data/world';
import { advanceTurn, advanceWatches, newClock, type Clock, type ClockEvent } from './clock';
import { roll, rollPick } from './dice';
import type { Combat } from './initiative';
import type { Stat } from './model';
import { distance } from './hex';
import { createRng, type Rng } from './rng';
import { bfs, type AdventureSite, type Encounter } from './sitegen';
import { upgradeQuest, zoneFor, type World } from './worldgen';

/**
 * Кампанія (SPEC 5.3): згенерований світ + усе, що змінилося під час гри.
 * Світ лишається незмінним «першоджерелом»; правки Майстра й стан гри лежать поруч.
 */

export type HexVisibility = 'hidden' | 'known' | 'revealed';

export interface HexState {
  state: HexVisibility;
  notes: string;
  gmNotes: string;
  /** Правки Майстра: вільний текст замість рядка таблиці (не перекладається). */
  landmarkText?: string;
  detailText?: string;
  /** Досліджені місця гекса: 'landmark', 'detail' (SPEC 6.8). */
  explored?: string[];
  /** Що знайдено на гексі — короткі записи, видно в картці. */
  found?: string[];
  /** Тут знайшли затишну місцину: можна відпочити без зустрічей. */
  restSpot?: boolean;
}

export interface RoomState {
  state: 'hidden' | 'revealed' | 'cleared';
  /** Індекси забраних скарбів кімнати. */
  taken: number[];
  notes: string;
}

export interface SiteState {
  rooms: Record<number, RoomState>;
  /** Знайдені таємні проходи `a-b`. */
  secretsFound: string[];
  /** Ходи всередині (с. 20): зустріч кожні 3 ходи. */
  turns: number;
  partyRoom: number | null;
}

/**
 * Що це за запис — для фільтрів і вигляду журналу-оповіді.
 * story — поворотні миті (початок, нова група, загибель, квест); вони видні за будь-якого фільтра.
 */
export type LogKind = 'story' | 'travel' | 'find' | 'fight' | 'camp' | 'town' | 'roll' | 'time';

export interface LogEntry {
  at: string;
  text: string;
  /** Старі записи без типу класифікує `logKind` у журналі. */
  kind?: LogKind;
  /** Кидок Майстра потай — видно лише в режимі Майстра (SPEC 6.6). */
  secret?: boolean;
  /** День і варта гри на момент запису. */
  day?: number;
  watch?: number;
}

/** «Зовнішнє» мишеня: лист на іншому пристрої, тут лише ім'я, ПЗ і МОТ для смуги (SPEC 2.2). */
export interface ExternalMouse {
  id: string;
  name: string;
  hp: Stat;
  dex: number;
}

export interface Campaign {
  schemaVersion: number;
  id: string;
  name: string;
  mode: 'oracle' | 'gm';
  createdAt: string;
  lastPlayedAt: string;
  world: World;
  hexes: Record<number, HexState>;
  partyHex: number;
  sites: Record<string, SiteState>;
  currentSite: string | null;
  rumoursHeard: number[];
  /** Режим Майстра зараз увімкнено: видно все, можна редагувати (SPEC 2.1). */
  gmView: boolean;
  log: LogEntry[];
  /** Мишенята гравців — id з бібліотеки (лист один на всі пригоди). */
  playerIds: string[];
  external: ExternalMouse[];
  /** Порядок у смузі = порядок ходу (SPEC 2.3). */
  turnOrder: string[];
  activeTurn: number;
  combat: Combat | null;
  clock: Clock;
  /** Група несе запалене джерело світла в локації. */
  lit: boolean;
  settings: { dice: 'app' | 'physical' };
  /** Свій квест, якщо гравці чи Майстер написали його самі (SPEC 6.4, крок 4). */
  questText?: string;
  /** Соло: перший пошук найманців безкоштовний, без перевірки ВОЛ (SPEC 6.4, крок 7). */
  freeHireSearch?: boolean;
  /** Загиблі мишенята гравців (с. 10) — для журналу й екрана «Група загинула». */
  fallen?: FallenMouse[];
  /** Зернятка зі здобичі, ще не перетворені на ПД (с. 11: ПД — коли скарб у безпечному місці). */
  pendingXp?: number;
  /** Квест виконано: показуємо фінальний екран, доки гравці не вирішать грати далі. */
  ended?: { outcome: 'quest'; day: number; at: string };
}

export const CAMPAIGN_SCHEMA = 4;

/** Міграції кампаній за schemaVersion (SPEC 7). */
export interface FallenMouse {
  id: string;
  name: string;
  day: number;
  hexN: number;
}

/**
 * Загибель мишеняти гравця: воно виходить із групи й черги, гекс пам'ятає місце,
 * де лишилися його речі (West Marches: світ не скидається, наслідки лишаються).
 */
export function buryMouse(c: Campaign, m: { id: string; name: string }): Campaign {
  if (!c.playerIds.includes(m.id)) return c;
  const fallen: FallenMouse = { id: m.id, name: m.name, day: c.clock.day, hexN: c.partyHex };
  const hs = c.hexes[c.partyHex];
  const note = `Тут загинуло мишеня ${m.name} (день ${c.clock.day}); його речі лишилися тут.`;
  return log(
    {
      ...c,
      playerIds: c.playerIds.filter((id) => id !== m.id),
      turnOrder: c.turnOrder.filter((id) => id !== m.id),
      activeTurn: 0,
      fallen: [...(c.fallen ?? []), fallen],
      hexes: hs ? { ...c.hexes, [c.partyHex]: { ...hs, found: [...(hs.found ?? []), note] } } : c.hexes,
    },
    `${m.name} загинуло.`,
    'story',
  );
}

/** Уся група загинула: немає ні локальних, ні зовнішніх мишенят. */
export const partyWiped = (c: Campaign) => c.playerIds.length === 0 && c.external.length === 0 && (c.fallen?.length ?? 0) > 0;

/** Нове мишеня приєднується до групи (с. 10: новий персонаж — за першої нагоди). */
export function joinParty(c: Campaign, ids: string[], names: string[]): Campaign {
  const fresh = ids.filter((id) => !c.playerIds.includes(id));
  if (!fresh.length) return c;
  return log({ ...c, playerIds: [...c.playerIds, ...fresh], turnOrder: [...c.turnOrder, ...fresh] }, `До групи приєдналися: ${names.join(', ')}.`, 'story');
}

/** Після загибелі всієї групи — нова група вирушає з дому в той самий світ. */
export function newParty(c: Campaign, ids: string[], names: string[]): Campaign {
  const base: Campaign = { ...c, partyHex: 1, currentSite: null, combat: null, lit: false, activeTurn: 0, playerIds: [], turnOrder: [] };
  return log(joinParty(base, ids, names), 'Нова група вирушає з дому. Світ пам’ятає все, що відкрила попередня.', 'story');
}

export function migrateCampaign(data: unknown, from: number): Campaign {
  let c = data as Record<string, unknown>;
  if (from < 2) {
    const w = c.world as World;
    c = {
      ...c,
      schemaVersion: 2,
      playerIds: [],
      external: [],
      turnOrder: [],
      activeTurn: 0,
      combat: null,
      clock: newClock(createRng(`${w.seed}/clock`)),
      lit: false,
      settings: { dice: 'app' },
    };
  }
  if (from < 3) {
    // Сетинг без людей (SPEC 1.4): «людське місто» → пагорби, той самий номер орієнтира.
    const w = c.world as World;
    const hexes = w.hexes.map((h) => {
      const t = h.type as string;
      return t === 'humanTown'
        ? { ...h, type: 'hills' as const, landmarkId: h.landmarkId.replace('landmark.humanTown.', 'landmark.hills.'), difficult: true }
        : h;
    });
    c = { ...c, schemaVersion: 3, world: { ...w, hexes } };
  }
  if (from < 4) {
    // Зв'язні тексти (SPEC 6.7, 0.6): квест із к66 × 3 → історія з того самого гачка й головної локації.
    const w = c.world as World;
    c = { ...c, schemaVersion: 4, world: { ...w, quest: upgradeQuest(w) } };
  }
  return c as unknown as Campaign;
}

export interface CampaignOptions {
  id: string;
  name: string;
  mode: 'oracle' | 'gm';
  playerIds?: string[];
  external?: ExternalMouse[];
  turnOrder?: string[];
  season?: Season;
  dice?: 'app' | 'physical';
  questText?: string;
}

const now = () => new Date().toISOString();

export function createCampaign(world: World, opts: CampaignOptions): Campaign {
  const hexes: Record<number, HexState> = {};
  for (const h of world.hexes) hexes[h.n] = { state: h.n === 1 ? 'revealed' : 'hidden', notes: '', gmNotes: '' };
  const sites: Record<string, SiteState> = {};
  for (const s of world.sites) sites[s.id] = emptySiteState(s);
  let c: Campaign = {
    schemaVersion: CAMPAIGN_SCHEMA,
    id: opts.id,
    name: opts.name,
    mode: opts.mode,
    createdAt: now(),
    lastPlayedAt: now(),
    world,
    hexes,
    partyHex: 1,
    sites,
    currentSite: null,
    rumoursHeard: [],
    // Майстер починає з «Підготовки»: бачить і правит усе до початку гри.
    gmView: opts.mode === 'gm',
    log: [],
    playerIds: opts.playerIds ?? [],
    external: opts.external ?? [],
    turnOrder: opts.turnOrder ?? [...(opts.playerIds ?? []), ...(opts.external ?? []).map((e) => e.id)],
    activeTurn: 0,
    combat: null,
    clock: newClock(createRng(`${world.seed}/clock`), opts.season ?? 'spring'),
    lit: false,
    settings: { dice: opts.dice ?? 'app' },
    questText: opts.questText,
    freeHireSearch: (opts.playerIds?.length ?? 0) + (opts.external?.length ?? 0) === 1,
  };
  // Замовник квесту розповідає чутку про головну локацію — гравцям є куди йти.
  c = hearRumour(c, 1);
  return log(c, 'Пригода почалася в домашньому поселенні.', 'story');
}

function emptySiteState(s: AdventureSite): SiteState {
  const rooms: Record<number, RoomState> = {};
  for (const r of s.rooms) rooms[r.i] = { state: 'hidden', taken: [], notes: '' };
  return { rooms, secretsFound: [], turns: 0, partyRoom: null };
}

export const LOG_LIMIT = 1000;

export function log(c: Campaign, text: string, kind?: LogKind, secret = false): Campaign {
  const entry: LogEntry = { at: now(), text, day: c.clock?.day, watch: c.clock?.watch, ...(kind ? { kind } : {}), ...(secret ? { secret } : {}) };
  // Журнал — це історія пригоди, тож тримаємо довгу; найстаріше відпадає лише після тисячі записів.
  return { ...c, lastPlayedAt: now(), log: [...c.log, entry].slice(-LOG_LIMIT) };
}

/** Група звітує замовнику: квест виконано, пригода дістає фінал (світ лишається — можна грати далі). */
export function completeQuest(c: Campaign): Campaign {
  return log({ ...c, ended: { outcome: 'quest', day: c.clock.day, at: now() } }, 'Квест виконано! Замовник дякує групі.', 'story');
}

/** Після фіналу: світ не скидається, ті самі мишенята мандрують далі. */
export function playOn(c: Campaign): Campaign {
  return log({ ...c, ended: undefined }, 'Історія триває: група шукає нових пригод у знайомих краях.', 'story');
}

/**
 * Подорож: варти минають, на ранковій і вечірній — кидок на зустріч (с. 21).
 * У поселенні група не в дикій місцевості; у диких землях зустрічі частіші (домашнє правило).
 */
export function travelTime(c: Campaign, watches: number, rng: Rng): { campaign: Campaign; events: ClockEvent[] } {
  const hex = c.world.hexes[c.partyHex - 1];
  const wilderness = hex.settlement === undefined;
  const wilds = c.world.houseRules.dangerByDistance && hex.zone === 'wilds';
  const { clock, events } = advanceWatches(rng, c.clock, watches, { wilderness, wilds });
  return { campaign: { ...c, clock }, events };
}

/** Хід у локації: годинник і світло; третій хід — кидок на зустріч (с. 20). */
export function siteTurn(c: Campaign, rng: Rng): { campaign: Campaign; events: ClockEvent[] } {
  const turn = c.currentSite ? c.sites[c.currentSite].turns : 0;
  const { clock, events } = advanceTurn(rng, c.clock, { lit: c.lit, siteTurn: turn });
  return { campaign: { ...c, clock }, events };
}

/** Рядок таблиці зустрічей для поточної зони або локації. */
export function rollEncounterEntry(c: Campaign, rng: Rng): Encounter | null {
  const zone = c.world.hexes[c.partyHex - 1].zone;
  // У домашньому гексі власної таблиці немає — беремо найближчу зону.
  const table = c.currentSite
    ? c.world.sites.find((s) => s.id === c.currentSite)?.encounters
    : (c.world.encounters[zone] ?? c.world.encounters.outskirts ?? c.world.encounters.borderland ?? c.world.encounters.wilds);
  return table ? table[roll(rng, 6) - 1] : null;
}

const patchHex = (c: Campaign, n: number, patch: Partial<HexState>): Campaign => ({
  ...c,
  hexes: { ...c.hexes, [n]: { ...c.hexes[n], ...patch } },
});

/** Почута чутка переводить гекс у «Відомий» (SPEC 6.7). */
export function hearRumour(c: Campaign, n: number): Campaign {
  const r = c.world.rumours.find((x) => x.n === n);
  if (!r) return c;
  let next: Campaign = { ...c, rumoursHeard: [...new Set([...c.rumoursHeard, n])] };
  if (next.hexes[r.hexN].state === 'hidden') next = patchHex(next, r.hexN, { state: 'known' });
  return next;
}

export type MoveResult = { campaign: Campaign; revealed: boolean; watches: number } | { error: 'not-adjacent' };

/** Перехід групи в сусідній гекс (с. 21): 1 варта, складна місцевість — 2. Майстер може переставити куди завгодно. */
export function moveParty(c: Campaign, to: number): MoveResult {
  const from = c.world.hexes[c.partyHex - 1];
  const dest = c.world.hexes[to - 1];
  if (!dest) return { error: 'not-adjacent' };
  if (!c.gmView && distance(from, dest) !== 1) return { error: 'not-adjacent' };
  const revealed = c.hexes[to].state !== 'revealed';
  let next: Campaign = { ...c, partyHex: to, currentSite: null };
  if (revealed) next = patchHex(next, to, { state: 'revealed' });
  const watches = dest.difficult ? 2 : 1;
  next = log(next, `Група перейшла до гекса ${to}${dest.difficult ? ' (складна місцевість, 2 варти)' : ''}.`, 'travel');
  return { campaign: next, revealed, watches };
}

/**
 * «Перекинути» в оракулі (SPEC 6.5): новий орієнтир і деталь для звичайного гекса,
 * якщо результат не подобається столу. Ключові гекси (дім, локації, поселення) не чіпаємо.
 */
export function rerollHex(c: Campaign, n: number, rng: Rng): Campaign | null {
  const h = c.world.hexes[n - 1];
  if (!h || (h.role !== 'filler' && h.role !== 'safe')) return null;
  const pick = c.world.houseRules.dangerByDistance
    ? ({ home: 'low', outskirts: 'low', borderland: 'normal', wilds: 'high' } as const)[zoneFor(h.ring, c.world.radius)]
    : 'normal';
  let d6 = rollPick(rng, 6, pick);
  if (d6 === 1) d6 = 2; // нове поселення посеред гри перекиданням не з'являється
  const hexes = c.world.hexes.map((x) =>
    x.n === n
      ? {
          ...x,
          landmarkId: landmarkId(x.type, roll(rng, LANDMARK_COUNT)),
          detailId: h.role === 'safe' ? x.detailId : hexDetailId(d6, roll(rng, 8)),
        }
      : x,
  );
  return log({ ...c, world: { ...c.world, hexes } }, `Гекс ${n} перекинуто.`, 'travel');
}

// ── Локація ──────────────────────────────────────────────────────────

export function siteAdjacency(site: AdventureSite, found: string[], all: boolean): Map<number, Set<number>> {
  const adj = new Map<number, Set<number>>();
  for (const r of site.rooms) adj.set(r.i, new Set());
  for (const l of site.links) {
    if (l.secret && !all && !found.includes(`${l.a}-${l.b}`)) continue;
    adj.get(l.a)!.add(l.b);
    adj.get(l.b)!.add(l.a);
  }
  return adj;
}

export function enterSite(c: Campaign, siteId: string, entrance: number): Campaign {
  const st = c.sites[siteId];
  const next: Campaign = {
    ...c,
    currentSite: siteId,
    sites: {
      ...c.sites,
      [siteId]: {
        ...st,
        partyRoom: entrance,
        rooms: { ...st.rooms, [entrance]: { ...st.rooms[entrance], state: st.rooms[entrance].state === 'hidden' ? 'revealed' : st.rooms[entrance].state } },
      },
    },
  };
  return log(next, `Група увійшла до локації через вхід ${entrance + 1}.`, 'travel');
}

export type RoomMove = { campaign: Campaign; encounterCheck: boolean } | { error: 'not-adjacent' };

/** Перехід до сусідньої кімнати — основна дія, 1 хід; кожен третій хід — кидок на зустріч (с. 20). */
export function moveToRoom(c: Campaign, siteId: string, room: number): RoomMove {
  const site = c.world.sites.find((s) => s.id === siteId)!;
  const st = c.sites[siteId];
  const adj = siteAdjacency(site, st.secretsFound, c.gmView);
  if (!c.gmView && st.partyRoom !== null && !adj.get(st.partyRoom)?.has(room)) return { error: 'not-adjacent' };
  const turns = st.turns + 1;
  const rs = st.rooms[room];
  const next: Campaign = {
    ...c,
    sites: {
      ...c.sites,
      [siteId]: {
        ...st,
        turns,
        partyRoom: room,
        rooms: { ...st.rooms, [room]: { ...rs, state: rs.state === 'hidden' ? 'revealed' : rs.state } },
      },
    },
  };
  return { campaign: next, encounterCheck: turns % 3 === 0 };
}

/**
 * Шлях до кімнати через уже відкриті кімнати (і саму ціль): гравцеві не треба
 * вручну повертатися назад — кожен крок шляху все одно коштує хід.
 */
export function pathToRoom(c: Campaign, siteId: string, target: number): number[] | null {
  const site = c.world.sites.find((x) => x.id === siteId)!;
  const st = c.sites[siteId];
  if (st.partyRoom === null || st.partyRoom === target) return [];
  const adj = siteAdjacency(site, st.secretsFound, c.gmView);
  const passable = (i: number) => i === target || st.rooms[i].state !== 'hidden';
  const prev = new Map<number, number>([[st.partyRoom, -1]]);
  const queue = [st.partyRoom];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === target) break;
    for (const n of adj.get(cur) ?? []) {
      if (!prev.has(n) && passable(n)) {
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  if (!prev.has(target)) return null;
  const path: number[] = [];
  for (let at = target; at !== st.partyRoom; at = prev.get(at)!) path.unshift(at);
  return path;
}

/** Пошук таємного проходу з поточної кімнати. Знаходить усі таємні проходи кімнати. */
export function searchSecrets(c: Campaign, siteId: string): { campaign: Campaign; found: number } {
  const site = c.world.sites.find((s) => s.id === siteId)!;
  const st = c.sites[siteId];
  const here = st.partyRoom;
  const fresh = site.links
    .filter((l) => l.secret && (l.a === here || l.b === here))
    .map((l) => `${l.a}-${l.b}`)
    .filter((k) => !st.secretsFound.includes(k));
  const next = {
    ...c,
    sites: { ...c.sites, [siteId]: { ...st, turns: st.turns + 1, secretsFound: [...st.secretsFound, ...fresh] } },
  };
  return { campaign: fresh.length ? log(next, 'Знайдено таємний прохід!', 'find') : next, found: fresh.length };
}

export function patchRoom(c: Campaign, siteId: string, room: number, patch: Partial<RoomState>): Campaign {
  const st = c.sites[siteId];
  return { ...c, sites: { ...c.sites, [siteId]: { ...st, rooms: { ...st.rooms, [room]: { ...st.rooms[room], ...patch } } } } };
}

export { patchHex };

/** Глибина кімнат від входу — для розкладки схеми. */
export function roomDepths(site: AdventureSite): Map<number, number> {
  return bfs(siteAdjacency(site, [], true), site.entrances[0] ?? 0);
}
