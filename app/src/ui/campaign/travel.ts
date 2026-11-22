import type { Campaign } from '../../core/campaign';
import { DIRS, add } from '../../core/hex';
import type { WorldHex } from '../../core/worldgen';

export type Dir = keyof typeof DIRS;

/** Напрямки у вигляді компаса: верхній ряд — північ, нижній — південь (гекси з пласким верхом). */
export const COMPASS: Dir[] = ['nw', 'n', 'ne', 'sw', 's', 'se'];

export const DIR_NAMES: Record<Dir, string> = {
  n: 'Північ',
  ne: 'Північний схід',
  se: 'Південний схід',
  s: 'Південь',
  sw: 'Південний захід',
  nw: 'Північний захід',
};

export const DIR_ARROWS: Record<Dir, string> = { n: '↑', ne: '↗', se: '↘', s: '↓', sw: '↙', nw: '↖' };

export interface Exit {
  dir: Dir;
  /** Сусідній гекс або null — край мапи. */
  hex: WorldHex | null;
}

/** Шість виходів з гекса, де стоїть група, у порядку компаса. */
export function exits(c: Campaign): Exit[] {
  const here = c.world.hexes[c.partyHex - 1];
  return COMPASS.map((dir) => {
    const at = add(here, DIRS[dir]);
    return { dir, hex: c.world.hexes.find((h) => h.q === at.q && h.r === at.r) ?? null };
  });
}

/** Українська множина: 1 гекс, 2 гекси, 5 гексів (11–14 — завжди «гексів»). */
export function pluralWord(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return one;
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return few;
  return many;
}

export const plural = (n: number, one: string, few: string, many: string) => `${n} ${pluralWord(n, one, few, many)}`;

export const hexesWord = (n: number) => plural(n, 'гекс', 'гекси', 'гексів');
