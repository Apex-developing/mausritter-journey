import {
  BACKGROUNDS,
  BIRTHSIGNS,
  COAT_COLOURS,
  COAT_PATTERNS,
  backgroundFor,
  detailId,
  hirelingById,
  type BackgroundDef,
  type GrantRef,
} from '../data/character';
import { STARTING_WEAPONS, getItem } from '../data/items';
import { KIN_D6 } from '../data/kin';
import { FIRST_NAMES, SURNAMES } from '../data/uk/character';
import { parseDice, roll, rollAttribute, rollD66, rollSum } from './dice';
import {
  PLAYER_GRID,
  checkPlace,
  firstFreeCell,
  type Cell,
  type GridLayout,
  type Placeable,
} from './inventory';
import { stat, type ItemInstance, type Mouse } from './model';
import type { Rng } from './rng';

/**
 * Створення мишеняти (Правила, с. 6–7).
 *
 * Тлумачення, яких немає в книзі дослівно (позначені для перевірки):
 *  - до лука додаємо сагайдак стріл, до пращі — мішечок камінців: без них зброя марна;
 *  - автоматично атрибути місцями не міняємо — це вибір гравця в інтерфейсі.
 */

export interface GeneratedMouse {
  mouse: Mouse;
  hirelings: Mouse[];
}

export function placeable(it: ItemInstance): Placeable {
  const def = getItem(it.defId);
  return { uid: it.uid, shape: def.shape, allowedZones: def.allowedZones, cell: it.cell };
}

/** Генератор uid з того ж зерна — та сама генерація дає ті самі uid. */
function uidMaker(rng: Rng) {
  let n = 0;
  // Окрема гілка, щоб видача uid не зсувала кидки основного генератора.
  const base = rng.fork('uid').int(0, 2 ** 31).toString(36);
  return (prefix: string) => `${prefix}-${base}-${(n++).toString(36)}`;
}

/** Де предмет «хоче» лежати на старті: зброя — в лапах, обладунки й снаряди — на тілі. */
function preferredCells(defId: string): Cell[] {
  const def = getItem(defId);
  if (def.category === 'weapon') return [{ col: 0, row: 0 }, { col: 0, row: 1 }]; // домінуюча, потім інша лапа
  if (def.category === 'armour') return def.shape.w === 2 ? [{ col: 0, row: 1 }] : [{ col: 1, row: 0 }];
  if (def.category === 'ammo') return [{ col: 1, row: 0 }, { col: 1, row: 1 }];
  // Закляття накладають, тримаючи табличку в лапі (с. 12) — кладемо в іншу лапу, якщо вільна.
  if (def.category === 'spell') return [{ col: 0, row: 1 }];
  return [];
}

/**
 * Кладе предмети в сітку по черзі: спершу в бажану клітинку, інакше в першу
 * вільну (рюкзак → тіло → лапи). Що не влізло — поза сіткою (перевантаження).
 */
export function packItems(grid: GridLayout, defIds: string[], makeUid: () => string): ItemInstance[] {
  const out: ItemInstance[] = [];
  for (const defId of defIds) {
    const def = getItem(defId);
    const probe = { uid: '', shape: def.shape, allowedZones: def.allowedZones };
    const placed = out.map(placeable);
    const cell =
      preferredCells(defId).find((c) => checkPlace(grid, placed, probe, c) === null) ??
      firstFreeCell(grid, placed, probe);
    out.push({ uid: makeUid(), defId, usageMarked: 0, cell });
  }
  return out;
}

function withAmmo(weaponId: string): string[] {
  if (weaponId === 'weapon.bow' || weaponId === 'weapon.crossbow') return [weaponId, 'ammo.arrows'];
  if (weaponId === 'weapon.sling') return [weaponId, 'ammo.stones'];
  return [weaponId];
}

export function randomName(rng: Rng): string {
  return `${rng.pick(FIRST_NAMES)} ${rng.pick(SURNAMES)}`;
}

export function generateHireling(rng: Rng, type: string, employerId?: string): Mouse {
  const def = hirelingById.get(type);
  if (!def) throw new Error(`Невідомий найманець: ${type}`);
  const f = def.fixed;
  const id = uidMaker(rng)('hireling');
  return {
    id,
    kind: 'hireling',
    source: 'local',
    name: randomName(rng),
    hp: stat(f?.hp ?? roll(rng, 6)),
    str: stat(f?.str ?? rollSum(rng, 2, 6)),
    dex: stat(f?.dex ?? rollSum(rng, 2, 6)),
    wil: stat(f?.wil ?? rollSum(rng, 2, 6)),
    pips: 0,
    level: 1,
    xp: 0,
    items: [],
    grit: [],
    bank: { pips: 0, items: [] },
    kinId: f ? undefined : rng.fork('kin').pick(KIN_D6),
    hirelingType: type,
    wagePerDay: def.wage,
    employerId,
    attack: f?.attack,
  };
}

/** Кількість найманців, що шукають роботу (с. 14): кидок «Кількості». */
export function hirelingsAvailable(rng: Rng, type: string): number {
  const def = hirelingById.get(type);
  const d = def && parseDice(def.count);
  return d ? rollSum(rng, d.n, d.sides) : 1;
}

export interface MouseSpec {
  name?: string;
  str: number;
  dex: number;
  wil: number;
  hp: number;
  pips: number;
  /** Зброя на вибір (с. 6). */
  weapon: string;
  /** Додаткові предмети (для слабких мишенят або прегенів). */
  extra?: string[];
  kinId?: string;
  birthsignId?: string;
  coatId?: string;
  patternId?: string;
  detailId?: string;
  portrait?: string;
}

/** Збирає мишеня з готових значень — спільне для прегенів і випадкової генерації. */
export function buildMouse(rng: Rng, spec: MouseSpec, extraGrants: GrantRef[] = []): GeneratedMouse {
  const uid = uidMaker(rng);
  const bg = backgroundFor(spec.hp, spec.pips);
  const id = uid('mouse');
  const grants = [bg.a, bg.b, ...extraGrants];
  const itemIds = [
    ...withAmmo(spec.weapon),
    ...grants.flatMap((g) => ('item' in g ? [g.item] : [])),
    'light.torches',
    'food.rations',
    ...(spec.extra ?? []),
  ];
  // Обладунки й зброю кладемо першими, щоб вони зайняли лапи й тіло;
  // серед зброї — спершу важча, щоб вона опинилась у домінуючій лапі.
  const WEAPON_RANK = { heavy: 1, heavyRanged: 1, medium: 1.2, lightRanged: 1.4, light: 1.5, improvised: 1.6 };
  const order = (d: string) => {
    const def = getItem(d);
    if (def.category === 'armour') return 0;
    if (def.category === 'weapon') return WEAPON_RANK[def.weaponClass ?? 'light'];
    return def.category === 'ammo' ? 2 : 3;
  };
  itemIds.sort((a, b) => order(a) - order(b));

  const mouse: Mouse = {
    id,
    kind: 'player',
    source: 'local',
    name: spec.name ?? randomName(rng),
    portrait: spec.portrait,
    hp: stat(spec.hp),
    str: stat(spec.str),
    dex: stat(spec.dex),
    wil: stat(spec.wil),
    pips: spec.pips,
    level: 1,
    xp: 0,
    backgroundId: bg.id,
    kinId: spec.kinId ?? 'kin.mouse',
    birthsignId: spec.birthsignId,
    coatId: spec.coatId,
    patternId: spec.patternId,
    detailId: spec.detailId,
    items: packItems(PLAYER_GRID, itemIds, () => uid('item')),
    grit: [],
    bank: { pips: 0, items: [] },
  };

  const hirelings = grants
    .flatMap((g) => ('hireling' in g ? [g.hireling] : []))
    .map((type, n) => generateHireling(rng.fork(`hireling/${n}/${type}`), type, id));

  return { mouse, hirelings };
}

/** Випадкове мишеня строго за кроками с. 6–7. */
export function generateMouse(rng: Rng): GeneratedMouse {
  const str = rollAttribute(rng);
  const dex = rollAttribute(rng);
  const wil = rollAttribute(rng);
  const hp = roll(rng, 6);
  const pips = roll(rng, 6);

  // Слабке мишеня: ще один кидок по передісторіях; ≤9 — предмет А або Б, ≤7 — обидва.
  const best = Math.max(str, dex, wil);
  const extraGrants: GrantRef[] = [];
  if (best <= 9) {
    const other: BackgroundDef = rng.pick(BACKGROUNDS);
    if (best <= 7) extraGrants.push(other.a, other.b);
    else extraGrants.push(rng.next() < 0.5 ? other.a : other.b);
  }

  return buildMouse(
    rng,
    {
      str,
      dex,
      wil,
      hp,
      pips,
      weapon: rng.pick(STARTING_WEAPONS),
      kinId: rng.fork('kin').pick(KIN_D6),
      birthsignId: rng.pick(BIRTHSIGNS),
      coatId: rng.pick(COAT_COLOURS),
      patternId: rng.pick(COAT_PATTERNS),
      detailId: detailId(rollD66(rng)),
    },
    extraGrants,
  );
}
