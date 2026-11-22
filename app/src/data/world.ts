/**
 * Механіка таблиць світу (Правила, с. 21–39) — без текстів.
 * Тексти за тими самими ідентифікаторами — у `data/uk/world.ts`.
 */

/**
 * Сетинг застосунку — класичне звіряче фентезі без людей (рішення гравця, SPEC 1.4):
 * «людське місто» з правил замінено на пагорби, гори й болото.
 * `countryside` лишає старий ідентифікатор (і назву PNG), але це луки й поля.
 */
export type HexType = 'countryside' | 'forest' | 'river' | 'hills' | 'mountains' | 'swamp';
export const HEX_TYPES: HexType[] = ['countryside', 'forest', 'river', 'hills', 'mountains', 'swamp'];
export type Zone = 'home' | 'outskirts' | 'borderland' | 'wilds';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * Тип гекса к12 (замість к6 зі с. 26): 1–4 луки, 5–7 ліс, 8 річка, 9–10 пагорби, 11 болото, 12 гори.
 * Річка рідша за луки, бо зв'язність місцевості (worldgen.rollType) продовжує її сусідами.
 * Підсумок на 30 мапах — у SPEC 1.4.
 */
export const HEX_TYPE_D12: HexType[] = [
  'countryside', 'countryside', 'countryside', 'countryside', 'forest', 'forest',
  'forest', 'river', 'hills', 'hills', 'swamp', 'mountains',
];

export const LANDMARK_COUNT = 20;
export const landmarkId = (type: HexType, n: number) => `landmark.${type}.${n}`;
export const hexDetailId = (d6: number, d8: number) => (d6 === 1 ? 'hexdetail.1.0' : `hexdetail.${d6}.${d8}`);

/**
 * Безпечні місця (SPEC 6.7): тут можна відпочити — поселення, придорожній будинок
 * привітної миші, хатина відлюдника, самотня святиня, мирний природний об'єкт.
 */
export const SAFE_DETAILS = new Set(['hexdetail.1.0', 'hexdetail.2.3', 'hexdetail.2.6', 'hexdetail.4.2', 'hexdetail.4.6']);

/** Деталі, які природно стають локаціями пригод (печери, лігва, руїни, храми). */
export const SITE_DETAILS = [
  'hexdetail.2.7', 'hexdetail.3.3', 'hexdetail.3.4', 'hexdetail.3.6', 'hexdetail.3.7', 'hexdetail.3.8',
  'hexdetail.4.3', 'hexdetail.4.4', 'hexdetail.4.5', 'hexdetail.5.1', 'hexdetail.5.3', 'hexdetail.5.7',
  'hexdetail.6.6', 'hexdetail.6.7', 'hexdetail.6.8',
];

/** Складна місцевість (с. 21: струмки, пагорби, великі камені): дві варти на перетин. */
export const DIFFICULT_TYPES = new Set<HexType>(['river', 'hills', 'mountains', 'swamp']);
/** Де не ставимо поселення: посеред річки, болота чи на гірській вершині. */
export const UNSETTLED_TYPES = new Set<HexType>(['river', 'swamp', 'mountains']);

// ── Поселення (с. 28–29) ──
export const SETTLE_TABLE = 20;
/** Управління: к6 + розмір → номер рядка 1..6. */
export function governanceRow(total: number): number {
  if (total <= 3) return 1;
  if (total <= 5) return 2;
  if (total <= 7) return 3;
  if (total <= 9) return 4;
  if (total <= 11) return 5;
  return 6;
}

/** Послуги за розміром (домашнє правило, SPEC 6.7) — накопичуються. */
export const SERVICES_BY_SIZE: string[][] = [
  ['service.lodging', 'service.barter'],
  ['service.inn'],
  ['service.shop', 'service.hire-basic'],
  ['service.smith', 'service.hire-skilled'],
  ['service.bank', 'service.market', 'service.healer', 'service.hire-expert'],
  ['service.spells', 'service.transport'],
];
export function servicesFor(size: number, featureIds: string[]): string[] {
  const out = SERVICES_BY_SIZE.slice(0, size).flat();
  // Особливість «Затишна корчма» дає корчму навіть фермі; «Голубник» — політ на голубі.
  if (featureIds.includes('settle.feature.2') && !out.includes('service.inn')) out.push('service.inn');
  if (featureIds.includes('settle.feature.18')) out.push('service.pigeon');
  return out;
}

// ── Локації пригод (с. 35–37) ──
export const SITE_TABLES = { structure: 20, ruin: 12, inhabitants: 10, seeking: 8, secret: 6 } as const;

export type RoomKind = 'empty' | 'obstacle' | 'trap' | 'puzzle' | 'lair';
/** Тип кімнати к6 і пороги «є істота» / «є скарб» на к6 (с. 36). */
export const ROOM_TABLE: { kind: RoomKind; creatureUpTo: number; treasureUpTo: number }[] = [
  { kind: 'empty', creatureUpTo: 3, treasureUpTo: 1 },
  { kind: 'empty', creatureUpTo: 3, treasureUpTo: 1 },
  { kind: 'obstacle', creatureUpTo: 2, treasureUpTo: 1 },
  { kind: 'trap', creatureUpTo: 1, treasureUpTo: 2 },
  { kind: 'puzzle', creatureUpTo: 1, treasureUpTo: 5 },
  { kind: 'lair', creatureUpTo: 5, treasureUpTo: 4 },
];
export const ROOM_CONTENT_SIZE: Record<RoomKind, number> = { empty: 20, obstacle: 8, trap: 8, puzzle: 6, lair: 6 };

/** Мешканці локації (с. 35, к10) → істоти, з яких складати зустрічі й лігва. */
export const INHABITANT_CREATURES: Record<number, string[]> = {
  1: ['creature.mouse'],
  2: ['creature.mouse'],
  3: ['creature.rat'],
  4: ['creature.frog', 'creature.crow'],
  5: ['creature.mouse', 'creature.centipede'],
  6: ['creature.ghost'],
  7: ['creature.faerie'],
  8: ['creature.snake'],
  9: ['creature.centipede', 'creature.spider'],
  10: ['creature.cat', 'creature.rat'],
};

/** Мешканці локації → фракція зі с. 31, що за ними стоїть. */
export const INHABITANT_FACTION: Record<number, string> = {
  1: 'faction.cultists',
  2: 'faction.owl-sorcerer',
  3: 'faction.rat-bandits',
  4: 'faction.frog-prince',
  5: 'faction.tunnelers',
  6: 'faction.cultists',
  7: 'faction.faerie-queen',
  8: 'faction.snake-nest',
  9: 'faction.crow-coven',
  10: 'faction.cat-lord',
};

export const FACTIONS = [
  'faction.cat-lord', 'faction.noble', 'faction.tunnelers', 'faction.rat-bandits', 'faction.faerie-queen',
  'faction.owl-sorcerer', 'faction.snake-nest', 'faction.cultists', 'faction.frog-prince', 'faction.crow-coven',
];

// ── Істоти (с. 22–24) ──
export interface CreatureAttack {
  label: string;
  die: number;
  /** По якому атрибуту йде шкода, коли ПЗ вичерпано (с. 22–24: отруйні укуси — по МОТ). */
  target: 'str' | 'dex' | 'wil';
}

export interface CreatureDef {
  id: string;
  hp: number;
  str: number;
  dex: number;
  wil: number;
  armour?: number;
  attack: string;
  attacks: CreatureAttack[];
  /**
   * Скільки з'являється в зустрічі. У книзі не задано — домашнє правило:
   * щури й інші зграйні — к4, феї й ворони — к2, решта поодинці.
   */
  appearing: string;
  /** Рядок таблиці зустрічей: звичайна (1–3), незвичайна (4–5), небезпечна (6). */
  tier: 'common' | 'unusual' | 'dangerous';
  warband?: boolean;
  /** Зазнає шкоди лише від срібної або магічної зброї (привид, павук-привид). */
  silverOnly?: boolean;
}

const A = (label: string, die: number, target: CreatureAttack['target'] = 'str'): CreatureAttack => ({ label, die, target });

export const CREATURES: CreatureDef[] = [
  { id: 'creature.mouse', hp: 3, str: 9, dex: 9, wil: 9, attack: 'меч к6 або лук к6', attacks: [A('меч', 6), A('лук', 6)], appearing: '1', tier: 'common' },
  { id: 'creature.rat', hp: 3, str: 12, dex: 8, wil: 8, attack: 'тесак к6', attacks: [A('тесак', 6)], appearing: 'к4', tier: 'common' },
  { id: 'creature.spider', hp: 6, str: 8, dex: 15, wil: 10, armour: 1, attack: 'отруйний укус к6 (по МОТ)', attacks: [A('отруйний укус', 6, 'dex')], appearing: '1', tier: 'common' },
  { id: 'creature.frog', hp: 6, str: 12, dex: 15, wil: 8, armour: 1, attack: 'спис к10 або язик к6', attacks: [A('спис', 10), A('язик', 6)], appearing: '1', tier: 'unusual' },
  { id: 'creature.centipede', hp: 8, str: 10, dex: 12, wil: 8, armour: 1, attack: 'отруйний укус к6 (по МОТ)', attacks: [A('отруйний укус', 6, 'dex')], appearing: '1', tier: 'unusual' },
  { id: 'creature.faerie', hp: 6, str: 10, dex: 15, wil: 15, attack: 'срібна рапіра к8', attacks: [A('срібна рапіра', 8)], appearing: 'к2', tier: 'unusual' },
  { id: 'creature.ghost', hp: 9, str: 5, dex: 10, wil: 10, attack: 'крижаний дотик к8 (по ВОЛ)', attacks: [A('крижаний дотик', 8, 'wil')], appearing: '1', tier: 'unusual', silverOnly: true },
  { id: 'creature.crow', hp: 12, str: 12, dex: 15, wil: 15, armour: 1, attack: 'дзьоб к8', attacks: [A('дзьоб', 8)], appearing: 'к2', tier: 'unusual' },
  { id: 'creature.snake', hp: 12, str: 12, dex: 10, wil: 10, armour: 2, attack: 'укус к8', attacks: [A('укус', 8)], appearing: '1', tier: 'dangerous' },
  { id: 'creature.owl', hp: 15, str: 15, dex: 15, wil: 15, armour: 1, attack: 'укус к10', attacks: [A('укус', 10)], appearing: '1', tier: 'dangerous' },
  { id: 'creature.cat', hp: 15, str: 15, dex: 15, wil: 10, armour: 1, attack: 'удар к6, укус к8', attacks: [A('сильний удар', 6), A('укус', 8)], appearing: '1', tier: 'dangerous', warband: true },
];
export const creatureById: ReadonlyMap<string, CreatureDef> = new Map(CREATURES.map((c) => [c.id, c]));
export const ACTIVITY_COUNT = 12;

// ── Погода 2к6 (с. 21) ──
/** 2–12 → смуга 1..5 (2; 3–5; 6–8; 9–11; 12). Смуга 1 — погана для подорожі. */
export function weatherBand(roll2d6: number): number {
  if (roll2d6 <= 2) return 1;
  if (roll2d6 <= 5) return 2;
  if (roll2d6 <= 8) return 3;
  if (roll2d6 <= 11) return 4;
  return 5;
}
/** Погані для подорожі (виділені в книзі): за кожну варту — перевірка СИЛ або Виснажений. */
export const BAD_WEATHER = new Set([
  'weather.spring.1', 'weather.summer.1', 'weather.summer.2', 'weather.autumn.1', 'weather.autumn.2',
  'weather.winter.1', 'weather.winter.2', 'weather.winter.3',
]);

// ── Скарби (с. 38): цінність у зернятках і розмір у слотах ──
/** Цінні скарби к6: [зернятка, слоти]. */
export const VALUABLE: [number, number][] = [[100, 1], [500, 2], [400, 1], [500, 1], [1000, 1], [1500, 2]];
/** Великі скарби к6: [зернятка, слоти]. */
export const LARGE: [number, number][] = [[300, 2], [400, 4], [500, 4], [500, 4], [1000, 6], [1000, 4]];
/** Незвичайні к6: ціна в того, хто купує (с. 38); реліквія, папери й мапа — без ціни, це зачіпки. */
export const UNUSUAL_VALUE = [200, 200, 300, 0, 0, 0];
