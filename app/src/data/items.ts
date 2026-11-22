import type { Shape, Zone } from '../core/inventory';

/**
 * Каталог предметів (Правила, с. 7–9, 13, 44 і картки предметів і станів).
 * Тут лише механіка; назви й описи — у `data/<мова>/items.ts` за тим самим `id`.
 */

export type ItemCategory =
  | 'weapon'
  | 'ammo'
  | 'armour'
  | 'light'
  | 'food'
  | 'gear'
  | 'spell'
  | 'condition'
  | 'treasure';

export type WeaponClass = 'improvised' | 'light' | 'medium' | 'heavy' | 'lightRanged' | 'heavyRanged';

/**
 * Коли ставиться позначка витрати (Правила, с. 8):
 *  - afterCombat:       після бою к6, на 4–6 позначка (зброя, обладунки, снаряди)
 *  - alwaysAfterCombat: завжди після бою (імпровізована й посріблена зброя)
 *  - everySixTurns:     кожні 6 ходів, поки горить (смолоскипи, ліхтарі)
 *  - onEat:             після прийому їжі (пайки)
 *  - onCast:            за кожну 4–6 на кістках Могутності (закляття)
 *  - manual:            коли попросить Майстер (інше спорядження)
 *  - none:              не витрачається (стани, папери)
 */
export type UsageRule =
  | 'afterCombat'
  | 'alwaysAfterCombat'
  | 'everySixTurns'
  | 'onEat'
  | 'onCast'
  | 'manual'
  | 'none';

export interface ItemDef {
  id: string;
  category: ItemCategory;
  shape: Shape;
  allowedZones: readonly Zone[];
  usageMax: 0 | 3 | 6;
  usageRule: UsageRule;
  /** destroy — предмет зникає; exhausted — лишається вичерпаним до перезарядки/ремонту. */
  onDepleted: 'destroy' | 'exhausted';
  weaponClass?: WeaponClass;
  damage?: string; // 'к6/к8'
  defence?: number;
  cost?: number; // у зернятках
  /** Ключ зображення в manifest.json; за замовчуванням — `id`. */
  image?: string;
}

const CARRY: Zone[] = ['paw', 'body', 'pack'];
const ANYWHERE: Zone[] = ['paw', 'body', 'pack', 'grit'];
const ONE: Shape = { w: 1, h: 1 };
const TALL: Shape = { w: 1, h: 2 };
const WIDE: Shape = { w: 2, h: 1 };

const WEAPON: Record<WeaponClass, Pick<ItemDef, 'shape' | 'damage' | 'cost' | 'usageRule'>> = {
  improvised: { shape: ONE, damage: 'к6', cost: 1, usageRule: 'alwaysAfterCombat' },
  light: { shape: ONE, damage: 'к6', cost: 10, usageRule: 'afterCombat' },
  medium: { shape: ONE, damage: 'к6/к8', cost: 20, usageRule: 'afterCombat' },
  heavy: { shape: TALL, damage: 'к10', cost: 40, usageRule: 'afterCombat' },
  lightRanged: { shape: ONE, damage: 'к6', cost: 10, usageRule: 'afterCombat' },
  heavyRanged: { shape: TALL, damage: 'к8', cost: 40, usageRule: 'afterCombat' },
};

function weapon(id: string, weaponClass: WeaponClass, extra: Partial<ItemDef> = {}): ItemDef {
  return {
    id,
    category: 'weapon',
    allowedZones: CARRY,
    usageMax: 3,
    // Зброя з усіма позначками не зникає, а чекає ремонту (Правила, с. 8: «вичерпується чи знищується»).
    onDepleted: weaponClass === 'improvised' ? 'destroy' : 'exhausted',
    weaponClass,
    ...WEAPON[weaponClass],
    ...extra,
  };
}

function gear(id: string, cost?: number, extra: Partial<ItemDef> = {}): ItemDef {
  return {
    id,
    category: 'gear',
    shape: ONE,
    allowedZones: CARRY,
    usageMax: 3,
    usageRule: 'manual',
    onDepleted: 'destroy',
    cost,
    ...extra,
  };
}

function spell(id: string): ItemDef {
  return {
    id,
    category: 'spell',
    shape: ONE,
    allowedZones: CARRY,
    usageMax: 3,
    usageRule: 'onCast',
    onDepleted: 'exhausted',
  };
}

function condition(id: string): ItemDef {
  return {
    id,
    category: 'condition',
    shape: ONE,
    allowedZones: ANYWHERE,
    usageMax: 0,
    usageRule: 'none',
    onDepleted: 'destroy',
  };
}

const PAPER = { usageMax: 0, usageRule: 'none' } as const;

export const ITEMS: ItemDef[] = [
  // ── Зброя (с. 9, 44) ──
  weapon('weapon.improvised', 'improvised'),
  weapon('weapon.dagger', 'light'),
  weapon('weapon.needle', 'light'),
  weapon('weapon.sword', 'medium'),
  weapon('weapon.axe', 'medium'),
  weapon('weapon.mace', 'medium'),
  weapon('weapon.hammer', 'medium'),
  weapon('weapon.pickaxe', 'medium', { cost: 10 }),
  weapon('weapon.spear', 'heavy'),
  weapon('weapon.hookpike', 'heavy'),
  weapon('weapon.warhammer', 'heavy'),
  weapon('weapon.junk-hook', 'heavy'),
  weapon('weapon.sling', 'lightRanged'),
  weapon('weapon.hand-crossbow', 'lightRanged'),
  weapon('weapon.bow', 'heavyRanged'),
  weapon('weapon.crossbow', 'heavyRanged'),

  // ── Снаряди: носять у слоті тіла ──
  { id: 'ammo.arrows', category: 'ammo', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'destroy', cost: 5 },
  { id: 'ammo.stones', category: 'ammo', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'destroy', cost: 1 },

  // ── Обладунки: легкі — інша лапа + тіло (2×1), важкі — два слоти тіла (1×2) ──
  { id: 'armour.light', category: 'armour', shape: WIDE, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'exhausted', defence: 1, cost: 150 },
  { id: 'armour.shield-jacket', category: 'armour', shape: WIDE, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'exhausted', defence: 1, cost: 150 },
  { id: 'armour.heavy', category: 'armour', shape: TALL, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'exhausted', defence: 1, cost: 500 },
  { id: 'armour.lead-coat', category: 'armour', shape: TALL, allowedZones: CARRY, usageMax: 3, usageRule: 'afterCombat', onDepleted: 'exhausted', defence: 1, cost: 500 },

  // ── Світло і їжа ──
  { id: 'light.torches', category: 'light', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'everySixTurns', onDepleted: 'destroy', cost: 10 },
  { id: 'light.lantern', category: 'light', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'everySixTurns', onDepleted: 'exhausted', cost: 50 },
  { id: 'light.flashlight', category: 'light', shape: ONE, allowedZones: CARRY, usageMax: 6, usageRule: 'everySixTurns', onDepleted: 'exhausted', cost: 200 },
  { id: 'food.rations', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy', cost: 5 },
  { id: 'food.dried-mushrooms', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },
  { id: 'food.honey', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },
  { id: 'food.cheese', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },
  { id: 'food.milk', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },
  { id: 'food.coffee', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },
  { id: 'food.ale-keg', category: 'food', shape: ONE, allowedZones: CARRY, usageMax: 3, usageRule: 'onEat', onDepleted: 'destroy' },

  // ── Спорядження, створене мишами (с. 44) ──
  gear('gear.sheet', 10),
  gear('gear.bellows', 10),
  gear('gear.book-blank', 300),
  gear('gear.book', 600),
  gear('gear.bucket', 5),
  gear('gear.caltrops', 10),
  gear('gear.chalk', 1),
  gear('gear.chisel', 5),
  gear('gear.pots', 10),
  gear('gear.crowbar', 10),
  gear('gear.drill', 10),
  gear('gear.glue', 5),
  gear('gear.grease', 5),
  gear('gear.hammer', 10),
  gear('gear.horn', 10),
  gear('gear.hourglass', 300),
  gear('gear.lockpicks', 100),
  gear('gear.metal-file', 5),
  gear('gear.mirror', 200),
  gear('gear.instrument', 200),
  gear('gear.net', 10),
  gear('gear.lock-small', 20),
  gear('gear.perfume', 50),
  gear('gear.dice', 5),
  gear('gear.shovel', 10),
  gear('gear.tent', 80),
  gear('gear.waterskin', 5),
  gear('gear.whistle', 5),
  gear('gear.pole', 1),
  gear('gear.spikes', 1),
  // ── Рідкісні товари: у книзі «створені людьми» (с. 44), у нашому світі — привізні, лише в містах ──
  gear('gear.fishhook', 20),
  gear('gear.incense', 20),
  gear('gear.lens', 200),
  gear('gear.chain', 40),
  gear('gear.matches', 80),
  gear('gear.lock-large', 100),
  gear('gear.twine', 40),
  gear('gear.soap', 10),
  gear('gear.thread', 20),
  gear('gear.mousetrap', 100),
  gear('gear.poison', 100),
  gear('gear.oil', 10),
  gear('gear.batteries', 50),
  // ── Лише з передісторій (с. 7) ──
  gear('gear.scissors'),
  gear('gear.holy-symbol'),
  gear('gear.wire'),
  gear('gear.bat-teeth'),
  gear('gear.spore-mask'),
  gear('gear.quill-ink'),
  gear('gear.compass'),
  gear('gear.bedroll'),
  gear('gear.disguise-kit'),
  gear('gear.loaded-dice'),
  gear('gear.spectacles'),
  gear('gear.felt-hat'),
  gear('gear.tome-fragment', undefined, PAPER),
  gear('gear.treasure-map', undefined, PAPER),
  gear('gear.sealed-documents', undefined, PAPER),
  gear('gear.promissory-note', undefined, PAPER),

  // ── Закляття (с. 13), 2к8 ──
  spell('spell.fireball'),
  spell('spell.heal'),
  spell('spell.magic-missile'),
  spell('spell.fear'),
  spell('spell.darkness'),
  spell('spell.restore'),
  spell('spell.be-understood'),
  spell('spell.ghost-beetle'),
  spell('spell.light'),
  spell('spell.invisible-ring'),
  spell('spell.knock'),
  spell('spell.grease'),
  spell('spell.grow'),
  spell('spell.invisibility'),
  spell('spell.catnip'),

  // ── Знайдені скарби (с. 38): назва й цінність — в екземплярі предмета ──
  { id: 'treasure.small', category: 'treasure', shape: ONE, allowedZones: CARRY, usageMax: 0, usageRule: 'none', onDepleted: 'destroy' },
  { id: 'treasure.wide', category: 'treasure', shape: WIDE, allowedZones: CARRY, usageMax: 0, usageRule: 'none', onDepleted: 'destroy' },
  { id: 'treasure.big', category: 'treasure', shape: { w: 2, h: 2 }, allowedZones: CARRY, usageMax: 0, usageRule: 'none', onDepleted: 'destroy' },

  // ── Стани (картки станів) ──
  condition('condition.exhausted'),
  condition('condition.frightened'),
  condition('condition.hungry'),
  condition('condition.injured'),
  condition('condition.drained'),
  condition('condition.custom'),
];

/** Закляття за кидком 2к8 (с. 13): індекс = результат − 2. */
export const SPELL_TABLE_2D8: string[] = [
  'spell.fireball', // 2
  'spell.heal', // 3
  'spell.magic-missile', // 4
  'spell.fear', // 5
  'spell.darkness', // 6
  'spell.restore', // 7
  'spell.be-understood', // 8
  'spell.ghost-beetle', // 9
  'spell.light', // 10
  'spell.invisible-ring', // 11
  'spell.knock', // 12
  'spell.grease', // 13
  'spell.grow', // 14
  'spell.invisibility', // 15
  'spell.catnip', // 16
];

export const itemById: ReadonlyMap<string, ItemDef> = new Map(ITEMS.map((i) => [i.id, i]));

export function getItem(id: string): ItemDef {
  const def = itemById.get(id);
  if (!def) throw new Error(`Невідомий предмет: ${id}`);
  return def;
}

/** Зброя, яку можна вибрати на старті (с. 6: «Зброя на вибір»). */
export const STARTING_WEAPONS = [
  'weapon.dagger',
  'weapon.needle',
  'weapon.sword',
  'weapon.axe',
  'weapon.mace',
  'weapon.spear',
  'weapon.hookpike',
  'weapon.sling',
  'weapon.bow',
] as const;
