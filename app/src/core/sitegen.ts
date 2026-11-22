import { SPELL_TABLE_2D8 } from '../data/items';
import {
  ACTIVITY_COUNT,
  CREATURES,
  INHABITANT_CREATURES,
  INHABITANT_FACTION,
  ROOM_CONTENT_SIZE,
  ROOM_TABLE,
  SITE_TABLES,
  type RoomKind,
  type Zone,
} from '../data/world';
import { roll, rollPick, rollSum, type Pick } from './dice';
import type { Rng } from './rng';

/**
 * Локації пригод (Правила, с. 34–39; SPEC 6.7 «Локації пригод»).
 * Усе зберігається як ідентифікатори рядків таблиць і числа кидків.
 */

export interface Encounter {
  n: number; // 1..6 — рядок таблиці
  creatureId: string;
  variant: number; // 1..6 — різновид з бестіарію
  activityId: string;
}

export type Treasure =
  | { kind: 'pips'; amount: number }
  | { kind: 'spell'; itemId: string }
  | { kind: 'sword'; swordN: number; weaponClass: 'medium' | 'light' | 'heavy'; curse?: { n: number; cure: number } }
  | { kind: 'trinket' | 'valuable' | 'unusual' | 'large' | 'useful'; n: number };

export interface Room {
  i: number;
  kind: RoomKind;
  contentId: string;
  creature?: { creatureId: string; variant: number };
  treasure: Treasure[];
  state: 'hidden' | 'revealed' | 'cleared';
  notes: string;
}

export interface RoomLink {
  a: number;
  b: number;
  secret: boolean;
}

export interface AdventureSite {
  id: string;
  hexN: number;
  main: boolean;
  structureId: string;
  ruinId: string;
  inhabitantsN: number;
  inhabitantsId: string;
  seekingId: string;
  secretId: string;
  /** Щонайменше дві фракції з конфліктними цілями (с. 34). */
  factions: string[];
  rooms: Room[];
  links: RoomLink[];
  entrances: number[];
  encounters: Encounter[];
}

export interface SiteOptions {
  id: string;
  hexN: number;
  main: boolean;
  zone: Zone;
  /** Небезпека за відстанню (домашнє правило): додаткові к20 скарбу. */
  dangerByDistance: boolean;
  /** Мешканці, нав'язані квестом (крок 1), інакше кидок к10. */
  inhabitantsN?: number;
  /** Друга фракція з мапи, якщо є. */
  rivalFaction?: string;
  /** Розмір мапи: на великих мапах головна локація буває великою. */
  large: boolean;
}

const ZONE_PICK: Record<Zone, Pick> = { home: 'low', outskirts: 'low', borderland: 'normal', wilds: 'high' };

export function generateSite(rng: Rng, o: SiteOptions): AdventureSite {
  const theme = rng.fork('theme');
  const inhabitantsN = o.inhabitantsN ?? roll(theme, SITE_TABLES.inhabitants);
  const site: AdventureSite = {
    id: o.id,
    hexN: o.hexN,
    main: o.main,
    structureId: `site.structure.${roll(theme, SITE_TABLES.structure)}`,
    ruinId: `site.ruin.${roll(theme, SITE_TABLES.ruin)}`,
    inhabitantsN,
    inhabitantsId: `site.inhabitants.${inhabitantsN}`,
    seekingId: `site.seeking.${roll(theme, SITE_TABLES.seeking)}`,
    secretId: `site.secret.${roll(theme, SITE_TABLES.secret)}`,
    factions: [],
    rooms: [],
    links: [],
    entrances: [],
    encounters: [],
  };

  // Фракції: мешканці + суперник з мапи або випадковий, щоб цілі конфліктували.
  const own = INHABITANT_FACTION[inhabitantsN];
  const rival =
    o.rivalFaction && o.rivalFaction !== own
      ? o.rivalFaction
      : theme.pick(Object.values(INHABITANT_FACTION).filter((f) => f !== own));
  site.factions = [own, rival];

  // Розмір — домашнє правило: мала 5–6, середня 8–10, велика 12–15.
  const layout = rng.fork('layout');
  const count = !o.main ? layout.int(5, 6) : o.large && layout.next() < 0.5 ? layout.int(12, 15) : layout.int(8, 10);
  const { links, entrances } = buildLayout(layout, count, o.main);
  site.links = links;
  site.entrances = entrances;

  const ownCreatures = INHABITANT_CREATURES[inhabitantsN];
  const rivalCreatures = rivalCreaturesFor(rival);
  const content = rng.fork('rooms');
  for (let i = 0; i < count; i++) {
    const row = ROOM_TABLE[roll(content, 6) - 1];
    // Той самий рядок таблиці двічі в одній локації — нудно; перекидаємо до трьох разів.
    let contentId = '';
    for (let t = 0; t < 3; t++) {
      contentId = `room.${row.kind}.${roll(content, ROOM_CONTENT_SIZE[row.kind])}`;
      if (!site.rooms.some((r) => r.contentId === contentId)) break;
    }
    const room: Room = {
      i,
      kind: row.kind,
      contentId,
      treasure: [],
      state: 'hidden',
      notes: '',
    };
    if (roll(content, 6) <= row.creatureUpTo) {
      const pool = content.next() < 0.7 ? ownCreatures : rivalCreatures;
      room.creature = { creatureId: content.pick(pool), variant: roll(content, 6) };
    }
    if (roll(content, 6) <= row.treasureUpTo) room.treasure = [{ kind: 'pips', amount: 0 }]; // позначка «тут скарб»
    site.rooms.push(room);
  }

  distributeTreasure(rng.fork('treasure'), site, o);
  site.encounters = siteEncounters(rng.fork('encounters'), ownCreatures, rivalCreatures, ZONE_PICK[o.zone]);
  return site;
}

/**
 * Схема кімнат (с. 34): дерево з короткими гілками, потім 1–2 петлі,
 * один з проходів петлі — таємний з шансом 1 до 2, і другий вхід для середніх і великих.
 */
function buildLayout(rng: Rng, count: number, main: boolean) {
  const links: RoomLink[] = [];
  const adj = new Map<number, Set<number>>();
  const connect = (a: number, b: number, secret = false) => {
    links.push({ a, b, secret });
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (let i = 1; i < count; i++) connect(rng.int(Math.max(0, i - 3), i - 1), i);

  const depth = bfs(adj, 0);
  const loops = count >= 8 ? 2 : 1;
  for (let l = 0, tries = 0; l < loops && tries < 50; tries++) {
    const a = rng.int(0, count - 1);
    const b = rng.int(0, count - 1);
    if (a === b || adj.get(a)?.has(b) || Math.abs((depth.get(a) ?? 0) - (depth.get(b) ?? 0)) > 2) continue;
    connect(Math.min(a, b), Math.max(a, b), l === loops - 1 && rng.next() < 0.5);
    l++;
  }

  const entrances = [0];
  if (count >= 8 || main) {
    const leaves = [...adj.entries()].filter(([k, v]) => k !== 0 && v.size === 1).map(([k]) => k);
    if (leaves.length) entrances.push(rng.pick(leaves));
  }
  return { links, entrances };
}

export function bfs(adj: Map<number, Set<number>>, start: number): Map<number, number> {
  const dist = new Map([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of adj.get(cur) ?? []) {
      if (!dist.has(n)) {
        dist.set(n, dist.get(cur)! + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

function rivalCreaturesFor(faction: string): string[] {
  const n = Object.entries(INHABITANT_FACTION).find(([, f]) => f === faction)?.[0];
  return n ? INHABITANT_CREATURES[Number(n)] : ['creature.mouse'];
}

/**
 * Скарби (с. 38): 2к20 + по к20 за кожну «так» на питання, + зона небезпеки (домашнє правило).
 * Розкладаються по кімнатах із позначкою «скарб», інакше — в найглибшу кімнату.
 */
function distributeTreasure(rng: Rng, site: AdventureSite, o: SiteOptions) {
  let dice = 2;
  const ruinedPlace = !['site.structure.6', 'site.structure.9', 'site.structure.19'].includes(site.structureId);
  if (ruinedPlace) dice++; // колишнє поселення, замок чи підземелля
  if (['site.secret.1', 'site.secret.6'].includes(site.secretId) || site.ruinId === 'site.ruin.2') dice++; // магічне місце
  if (site.rooms.some((r) => r.kind === 'lair' || r.kind === 'trap')) dice++; // звір чи підступна пастка
  if (o.main) dice++; // долали великі негаразди
  if (o.dangerByDistance) dice += o.zone === 'wilds' ? 2 : o.zone === 'borderland' ? 1 : 0;

  const loot: Treasure[] = Array.from({ length: dice }, () => rollTreasure(rng));
  const holders = site.rooms.filter((r) => r.treasure.length > 0);
  for (const r of site.rooms) r.treasure = [];
  const targets = holders.length ? holders : [site.rooms[site.rooms.length - 1]];
  loot.forEach((t, i) => targets[i % targets.length].treasure.push(t));
}

export function rollTreasure(rng: Rng): Treasure {
  const r = roll(rng, 20);
  if (r === 1) {
    const c = roll(rng, 6);
    const cursed = roll(rng, 6) === 1;
    return {
      kind: 'sword',
      swordN: roll(rng, 10),
      weaponClass: c <= 4 ? 'medium' : c === 5 ? 'light' : 'heavy',
      ...(cursed ? { curse: { n: roll(rng, 6), cure: roll(rng, 6) } } : {}),
    };
  }
  if (r === 2) return { kind: 'spell', itemId: SPELL_TABLE_2D8[rollSum(rng, 2, 8) - 2] };
  if (r === 3) return { kind: 'trinket', n: roll(rng, 6) };
  if (r === 4) return { kind: 'valuable', n: roll(rng, 6) };
  if (r === 5) return { kind: 'unusual', n: roll(rng, 6) };
  if (r <= 8) return { kind: 'large', n: roll(rng, 6) };
  if (r <= 10) return { kind: 'useful', n: roll(rng, 6) };
  const d = roll(rng, 6);
  if (r === 11) return { kind: 'pips', amount: d * 100 };
  if (r <= 14) return { kind: 'pips', amount: d * 50 };
  if (r <= 17) return { kind: 'pips', amount: d * 10 };
  return { kind: 'pips', amount: d * 5 };
}

/** Таблиця к6 (с. 21, 34): 1–3 звичайні, 4–5 незвичайні, 6 дивна чи небезпечна. */
export function siteEncounters(rng: Rng, own: string[], rival: string[], pick: Pick): Encounter[] {
  const dangerous = CREATURES.filter((c) => c.tier === 'dangerous').map((c) => c.id);
  return [1, 2, 3, 4, 5, 6].map((n) => {
    const pool = n <= 3 ? own : n <= 5 ? rival : dangerous;
    return {
      n,
      creatureId: rng.pick(pool),
      variant: rollPick(rng, 6, pick),
      activityId: `activity.${roll(rng, ACTIVITY_COUNT)}`,
    };
  });
}

/** Зустрічі дикої місцевості для зони: перевага/перешкода зсувають рядки (домашнє правило). */
export function zoneEncounters(rng: Rng, factionCreatures: string[], pick: Pick): Encounter[] {
  const byTier = (t: string) => CREATURES.filter((c) => c.tier === t).map((c) => c.id);
  const common = [...byTier('common'), ...factionCreatures];
  return [1, 2, 3, 4, 5, 6].map((n) => {
    // У диких землях «звичайні» рядки частіше заповнюють незвичайні істоти, в околицях — навпаки.
    const shifted = Math.min(6, Math.max(1, pick === 'high' && n <= 3 && rng.next() < 0.33 ? 4 : pick === 'low' && n >= 4 && n < 6 && rng.next() < 0.33 ? 1 : n));
    const pool = shifted <= 3 ? common : shifted <= 5 ? byTier('unusual') : byTier('dangerous');
    return { n, creatureId: rng.pick(pool), variant: roll(rng, 6), activityId: `activity.${roll(rng, ACTIVITY_COUNT)}` };
  });
}
