import { creatureById, type CreatureAttack } from '../data/world';
import { getItem } from '../data/items';
import { placeable } from './character';
import { parseDice, roll, rollSum, save } from './dice';
import { isEquipped, type Cell } from './inventory';
import type { Mouse, Stat } from './model';
import { gridOf } from './mouseOps';
import type { Rng } from './rng';

/**
 * Бій (Правила, с. 10, 21). Атаки завжди влучають: кидок кістки зброї мінус захист.
 * Шкода спершу знімає ПЗ, надлишок — атрибут (СИЛ, або МОТ/ВОЛ для особливих атак);
 * після шкоди атрибуту — перевірка цього атрибута, невдача — критична шкода.
 * Атрибут 0: СИЛ — смерть, МОТ — не може рухатися, ВОЛ — божевілля.
 */

export type AttackMode = 'normal' | 'impaired' | 'enhanced';
export type FighterState = 'ok' | 'down' | 'dead' | 'fled';
export type Attr = 'str' | 'dex' | 'wil';

export interface Fighter {
  id: string;
  side: 'party' | 'enemy';
  name: string;
  hp: Stat;
  str: Stat;
  dex: Stat;
  wil: Stat;
  armour: number;
  state: FighterState;
  creatureId?: string;
  variant?: number;
  /** Мишеня з іншого пристрою: лише ПЗ, решту гравець застосовує на своєму листі. */
  external?: boolean;
  /** Вже отримував шкоду атрибуту — для перевірки морального духу (с. 21). */
  bloodied?: boolean;
}

export interface DamageResult {
  attacker: string;
  target: string;
  label: string;
  rolls: number[];
  total: number;
  absorbed: number;
  hpLoss: number;
  attr: Attr;
  attrLoss: number;
  save?: { roll: number; success: boolean };
  outcome: 'scratch' | 'hp' | 'held' | 'critical' | 'dead' | 'paralysed' | 'mad' | 'immune';
  fighter: Fighter;
}

const stat = (v: number): Stat => ({ max: v, current: v });

/** Таблиці «У зустрічі» розраховані на звичайну групу: 3 мишенят і найманця. */
export const FOES_BASELINE = 4;

/**
 * Домашнє правило для гри без Майстра (SPEC 6.8): кількість ворогів пропорційна групі.
 * Соло проти 2к4 щурів — 1–2 щури, група з 4 — як у книзі. Мінімум — один.
 */
export function scaleFoes(n: number, partySize: number): number {
  if (partySize >= FOES_BASELINE) return n;
  return Math.max(1, Math.ceil((n * Math.max(1, partySize)) / FOES_BASELINE));
}

/** Вороги із зустрічі: кількість за таблицею істоти (домашнє правило, data/world.ts). */
export function spawnEnemies(rng: Rng, creatureId: string, variant: number, count?: number): Fighter[] {
  const c = creatureById.get(creatureId);
  if (!c) return [];
  const d = parseDice(c.appearing);
  const n = count ?? (d ? rollSum(rng, d.n, d.sides) : 1);
  return Array.from({ length: Math.max(1, n) }, (_, i) => ({
    id: `enemy-${creatureId}-${i}-${rng.int(0, 1e6).toString(36)}`,
    side: 'enemy' as const,
    name: n > 1 ? `${i + 1}` : '',
    hp: stat(c.hp),
    str: stat(c.str),
    dex: stat(c.dex),
    wil: stat(c.wil),
    armour: c.armour ?? 0,
    state: 'ok' as const,
    creatureId,
    variant,
  }));
}

/** Захист мишеняти: обладунки в лапах і на тілі; їжак без обладунків — 1 від колючок (SPEC 1.4). */
export function mouseArmour(m: Mouse): number {
  const grid = gridOf(m);
  const worn = m.items.filter((i) => getItem(i.defId).category === 'armour' && isEquipped(grid, placeable(i)) && i.usageMarked < getItem(i.defId).usageMax);
  const armour = worn.reduce((a, i) => a + (getItem(i.defId).defence ?? 0), 0);
  return armour === 0 && m.kinId === 'kin.hedgehog' ? 1 : armour;
}

export function mouseFighter(m: Mouse): Fighter {
  return { id: m.id, side: 'party', name: m.name, hp: m.hp, str: m.str, dex: m.dex, wil: m.wil, armour: mouseArmour(m), state: m.str.current > 0 ? 'ok' : 'dead' };
}

export interface WeaponOption {
  uid: string | null;
  label: string;
  die: number;
  /** Дві легкі зброї в обох лапах: дві кістки, береться краща (с. 9). */
  dual?: boolean;
  /** Магічна чи срібна — шкодить привидам. */
  magic?: boolean;
}

const pawCells = (c: Cell) => c.col === 0;

/**
 * Чим мишеня може атакувати зараз: зброя в лапах (с. 9).
 * Середня — к6 однією лапою, к8, якщо інша лапа вільна; дві легкі — дві кістки.
 * Без зброї — ослаблена атака к4 (с. 10).
 */
export function weaponOptions(m: Mouse): WeaponOption[] {
  const inPaws = m.items.filter((i) => i.cell && pawCells(i.cell) && getItem(i.defId).category === 'weapon' && i.usageMarked < getItem(i.defId).usageMax);
  const pawCount = m.items.filter((i) => i.cell && pawCells(i.cell)).reduce((a, i) => a + getItem(i.defId).shape.h, 0);
  const out: WeaponOption[] = [];
  for (const it of inPaws) {
    const def = getItem(it.defId);
    const name = it.customName || def.id;
    const magic = /магічн|срібн/i.test(it.customName ?? '');
    switch (def.weaponClass) {
      case 'medium':
        out.push({ uid: it.uid, label: name, die: pawCount <= 1 ? 8 : 6, magic });
        break;
      case 'heavy':
        out.push({ uid: it.uid, label: name, die: 10, magic });
        break;
      case 'heavyRanged':
        out.push({ uid: it.uid, label: name, die: 8, magic });
        break;
      default:
        out.push({ uid: it.uid, label: name, die: 6, magic });
    }
  }
  const lights = inPaws.filter((i) => getItem(i.defId).weaponClass === 'light');
  if (lights.length === 2) out.unshift({ uid: lights[0].uid, label: 'dual', die: 6, dual: true });
  if (!out.length) out.push({ uid: null, label: 'unarmed', die: 4 });
  return out;
}

export function rollAttack(rng: Rng, die: number, mode: AttackMode, dual = false): { rolls: number[]; total: number } {
  const d = mode === 'impaired' ? 4 : mode === 'enhanced' ? 12 : die;
  const rolls = dual && mode === 'normal' ? [roll(rng, d), roll(rng, d)] : [roll(rng, d)];
  return { rolls, total: Math.max(...rolls) };
}

/** Застосувати шкоду до бійця. Повертає новий стан бійця і що сталося. */
export function applyDamage(
  rng: Rng,
  target: Fighter,
  total: number,
  o: { attacker: string; label: string; rolls: number[]; attr?: Attr; magic?: boolean },
): DamageResult {
  const attr = o.attr ?? 'str';
  const base = { attacker: o.attacker, target: target.id, label: o.label, rolls: o.rolls, total, attr };
  const c = target.creatureId ? creatureById.get(target.creatureId) : undefined;
  if (c?.silverOnly && !o.magic) {
    return { ...base, absorbed: total, hpLoss: 0, attrLoss: 0, outcome: 'immune', fighter: target };
  }
  const dmg = Math.max(0, total - target.armour);
  const hpLoss = Math.min(target.hp.current, dmg);
  const attrLoss = dmg - hpLoss;
  let f: Fighter = { ...target, hp: { ...target.hp, current: target.hp.current - hpLoss } };
  if (dmg === 0) return { ...base, absorbed: total, hpLoss: 0, attrLoss: 0, outcome: 'scratch', fighter: f };
  if (attrLoss === 0) return { ...base, absorbed: total - dmg, hpLoss, attrLoss: 0, outcome: 'hp', fighter: f };

  const left = Math.max(0, f[attr].current - attrLoss);
  f = { ...f, [attr]: { ...f[attr], current: left }, bloodied: true };
  if (left === 0) {
    const outcome = attr === 'str' ? 'dead' : attr === 'dex' ? 'paralysed' : 'mad';
    return { ...base, absorbed: total - dmg, hpLoss, attrLoss, outcome, fighter: { ...f, state: attr === 'str' ? 'dead' : 'down' } };
  }
  if (f.external) return { ...base, absorbed: total - dmg, hpLoss, attrLoss, outcome: 'held', fighter: f };
  const s = save(rng, left);
  return {
    ...base,
    absorbed: total - dmg,
    hpLoss,
    attrLoss,
    save: s,
    outcome: s.success ? 'held' : 'critical',
    fighter: s.success ? f : { ...f, state: 'down' },
  };
}

/** Перевірка морального духу ворога (с. 21): невдача — тікає або здається. */
export function moraleCheck(rng: Rng, f: Fighter): { roll: number; success: boolean } {
  return save(rng, f.wil.current);
}

/** Хід ворога: випадкова атака по випадковому мишеняті, що ще стоїть. */
export function enemyAttack(rng: Rng, enemy: Fighter, party: Fighter[]): DamageResult | null {
  const targets = party.filter((p) => p.state === 'ok');
  const c = enemy.creatureId ? creatureById.get(enemy.creatureId) : undefined;
  if (!targets.length || !c || enemy.state !== 'ok') return null;
  const target = rng.pick(targets);
  const atk: CreatureAttack = rng.pick(c.attacks);
  const { rolls, total } = rollAttack(rng, atk.die, 'normal');
  return applyDamage(rng, target, total, { attacker: enemy.id, label: atk.label, rolls, attr: atk.target, magic: true });
}

/** Перенести результат бою на лист мишеняти: ПЗ, атрибути; критична — стан Травмований (с. 10). */
export function applyToMouse(m: Mouse, f: Fighter, injured: boolean, newUid: () => string): Mouse {
  let next: Mouse = { ...m, hp: f.hp, str: f.str, dex: f.dex, wil: f.wil };
  if (injured) {
    next = { ...next, items: [...next.items, { uid: newUid(), defId: 'condition.injured', usageMarked: 0, cell: null }] };
  }
  return next;
}

export const isOver = (enemies: Fighter[]) => enemies.every((e) => e.state !== 'ok');
