/**
 * Таблиці створення мишеняти (Правила, с. 6–7, 14, 45) — лише ідентифікатори.
 * Тексти — у `data/uk/character.ts`.
 */

/** Предмет передісторії: або предмет каталогу, або найманець. */
export type GrantRef = { item: string } | { hireling: string };

export interface BackgroundDef {
  id: string;
  hp: number; // 1–6
  pips: number; // 1–6
  a: GrantRef;
  b: GrantRef;
}

const i = (item: string): GrantRef => ({ item });
const h = (hireling: string): GrantRef => ({ hireling });

/** Передісторії: рядок — ПЗ, стовпчик — зернятка (с. 7). */
export const BACKGROUNDS: BackgroundDef[] = [
  { id: 'bg.test-subject', hp: 1, pips: 1, a: i('spell.magic-missile'), b: i('armour.lead-coat') },
  { id: 'bg.kitchen-forager', hp: 1, pips: 2, a: i('armour.shield-jacket'), b: i('gear.pots') },
  { id: 'bg.cage-dweller', hp: 1, pips: 3, a: i('spell.be-understood'), b: i('food.milk') },
  { id: 'bg.hedge-witch', hp: 1, pips: 4, a: i('spell.heal'), b: i('gear.incense') },
  { id: 'bg.leatherworker', hp: 1, pips: 5, a: i('armour.shield-jacket'), b: i('gear.scissors') },
  { id: 'bg.street-tough', hp: 1, pips: 6, a: i('weapon.dagger'), b: i('food.coffee') },
  { id: 'bg.mendicant-priest', hp: 2, pips: 1, a: i('spell.restore'), b: i('gear.holy-symbol') },
  { id: 'bg.beetleherd', hp: 2, pips: 2, a: h('hireling.loyal-beetle'), b: i('gear.pole') },
  { id: 'bg.ale-brewer', hp: 2, pips: 3, a: h('hireling.torchbearer'), b: i('food.ale-keg') },
  { id: 'bg.fishermouse', hp: 2, pips: 4, a: i('gear.net'), b: i('weapon.needle') },
  { id: 'bg.blacksmith', hp: 2, pips: 5, a: i('weapon.hammer'), b: i('gear.metal-file') },
  { id: 'bg.wireworker', hp: 2, pips: 6, a: i('gear.wire'), b: i('light.flashlight') },
  { id: 'bg.woodcutter', hp: 3, pips: 1, a: i('weapon.axe'), b: i('gear.twine') },
  { id: 'bg.bat-cultist', hp: 3, pips: 2, a: i('spell.darkness'), b: i('gear.bat-teeth') },
  { id: 'bg.tin-miner', hp: 3, pips: 3, a: i('weapon.pickaxe'), b: i('light.lantern') },
  { id: 'bg.trash-collector', hp: 3, pips: 4, a: i('weapon.junk-hook'), b: i('gear.mirror') },
  { id: 'bg.wall-rover', hp: 3, pips: 5, a: i('gear.fishhook'), b: i('gear.thread') },
  { id: 'bg.merchant', hp: 3, pips: 6, a: h('hireling.rat'), b: i('gear.promissory-note') },
  { id: 'bg.raft-crew', hp: 4, pips: 1, a: i('weapon.hammer'), b: i('gear.spikes') },
  { id: 'bg.worm-wrangler', hp: 4, pips: 2, a: i('gear.pole'), b: i('gear.soap') },
  { id: 'bg.sparrow-rider', hp: 4, pips: 3, a: i('gear.fishhook'), b: i('gear.spectacles') },
  { id: 'bg.sewer-guide', hp: 4, pips: 4, a: i('gear.metal-file'), b: i('gear.thread') },
  { id: 'bg.prison-guard', hp: 4, pips: 5, a: i('gear.chain'), b: i('weapon.spear') },
  { id: 'bg.fungus-farmer', hp: 4, pips: 6, a: i('food.dried-mushrooms'), b: i('gear.spore-mask') },
  { id: 'bg.dam-builder', hp: 5, pips: 1, a: i('gear.shovel'), b: i('gear.spikes') },
  { id: 'bg.cartographer', hp: 5, pips: 2, a: i('gear.quill-ink'), b: i('gear.compass') },
  { id: 'bg.trap-thief', hp: 5, pips: 3, a: i('food.cheese'), b: i('gear.glue') },
  { id: 'bg.vagabond', hp: 5, pips: 4, a: i('gear.tent'), b: i('gear.treasure-map') },
  { id: 'bg.grain-farmer', hp: 5, pips: 5, a: i('weapon.spear'), b: i('gear.whistle') },
  { id: 'bg.messenger', hp: 5, pips: 6, a: i('gear.bedroll'), b: i('gear.sealed-documents') },
  { id: 'bg.troubadour', hp: 6, pips: 1, a: i('gear.instrument'), b: i('gear.disguise-kit') },
  { id: 'bg.gambler', hp: 6, pips: 2, a: i('gear.loaded-dice'), b: i('gear.mirror') },
  { id: 'bg.sap-tapper', hp: 6, pips: 3, a: i('gear.bucket'), b: i('gear.spikes') },
  { id: 'bg.beekeeper', hp: 6, pips: 4, a: i('food.honey'), b: i('gear.net') },
  { id: 'bg.librarian', hp: 6, pips: 5, a: i('gear.tome-fragment'), b: i('gear.quill-ink') },
  { id: 'bg.scrap-noble', hp: 6, pips: 6, a: i('gear.felt-hat'), b: i('gear.perfume') },
];

export function backgroundFor(hp: number, pips: number): BackgroundDef {
  const bg = BACKGROUNDS.find((b) => b.hp === hp && b.pips === pips);
  if (!bg) throw new RangeError(`Немає передісторії для ПЗ ${hp}, зерняток ${pips}`);
  return bg;
}

/** Сузір'я к6, забарвлення к6, візерунок к6 (с. 6). */
export const BIRTHSIGNS = ['sign.star', 'sign.wheel', 'sign.acorn', 'sign.storm', 'sign.moon', 'sign.mother'] as const;
export const COAT_COLOURS = ['coat.chocolate', 'coat.black', 'coat.white', 'coat.tan', 'coat.grey', 'coat.blue'] as const;
export const COAT_PATTERNS = ['pattern.solid', 'pattern.brindle', 'pattern.patchy', 'pattern.banded', 'pattern.marbled', 'pattern.flecked'] as const;

/** Фізичні деталі к66 (с. 6): ключ — результат к66. */
export const DETAIL_IDS: number[] = [11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 31, 32, 33, 34, 35, 36, 41, 42, 43, 44, 45, 46, 51, 52, 53, 54, 55, 56, 61, 62, 63, 64, 65, 66];
export const detailId = (d66: number) => `detail.${d66}`;

/** Найманці (с. 14). Кількість — кістка, скільки шукають роботу. */
export interface HirelingDef {
  id: string;
  count: string; // 'к6'
  wage: number; // зернятка на день
  /** Мінімальний розмір поселення, де такі трапляються (SPEC 6.7, домашнє правило). */
  minSettlement: number;
  /** Нестандартні характеристики (щур із бестіарію); інакше — к6 ПЗ, 2к6 атрибути. */
  fixed?: { hp: number; str: number; dex: number; wil: number; attack?: string };
}

export const HIRELINGS: HirelingDef[] = [
  { id: 'hireling.torchbearer', count: 'к6', wage: 1, minSettlement: 3 },
  { id: 'hireling.labourer', count: 'к6', wage: 2, minSettlement: 3 },
  { id: 'hireling.tunneldigger', count: 'к4', wage: 5, minSettlement: 4 },
  { id: 'hireling.armourer', count: 'к2', wage: 8, minSettlement: 4 },
  { id: 'hireling.guide', count: 'к4', wage: 10, minSettlement: 4 },
  { id: 'hireling.mouse-at-arms', count: 'к6', wage: 10, minSettlement: 4 },
  { id: 'hireling.scholar', count: 'к2', wage: 20, minSettlement: 5 },
  { id: 'hireling.knight', count: 'к3', wage: 25, minSettlement: 5 },
  { id: 'hireling.interpreter', count: 'к2', wage: 30, minSettlement: 5 },
  // Лише з передісторій (с. 7). Платню не просять — вірні від початку.
  { id: 'hireling.loyal-beetle', count: '1', wage: 0, minSettlement: 99 },
  { id: 'hireling.rat', count: '1', wage: 0, minSettlement: 99, fixed: { hp: 3, str: 12, dex: 8, wil: 8, attack: 'к6' } },
];

export const hirelingById: ReadonlyMap<string, HirelingDef> = new Map(HIRELINGS.map((x) => [x.id, x]));

/** Рівні (с. 11): ПД для переходу, кістки захисту, витримка. */
export const LEVELS = [
  { level: 1, xp: 0, hpDice: 1, grit: 0 },
  { level: 2, xp: 1000, hpDice: 2, grit: 1 },
  { level: 3, xp: 3000, hpDice: 3, grit: 2 },
  { level: 4, xp: 6000, hpDice: 4, grit: 2 },
] as const;
