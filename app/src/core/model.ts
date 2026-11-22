import type { Cell } from './inventory';

/** Модель мишеняти (SPEC 5.2). Лише дані, без логіки. */

export interface Stat {
  max: number;
  current: number;
}

export interface ItemInstance {
  uid: string;
  defId: string;
  usageMarked: number;
  /** null — поза сіткою: перевантаження (Правила, с. 8). */
  cell: Cell | null;
  /** Для власних станів і перейменованих предметів. */
  customName?: string;
  /** Цінність скарбу в зернятках (с. 38): за неї ПД, коли скарб принесено в безпечне місце (с. 11). */
  value?: number;
  /** ПД за цей скарб уже нараховано. */
  credited?: boolean;
}

export interface Mouse {
  id: string;
  kind: 'player' | 'hireling';
  source: 'local' | 'external';
  name: string;
  portrait?: string;
  hp: Stat;
  str: Stat;
  dex: Stat;
  wil: Stat;
  pips: number;
  level: number;
  xp: number;
  /** Раса (SPEC 1.4); немає — миша. */
  kinId?: string;
  backgroundId?: string;
  birthsignId?: string;
  coatId?: string;
  patternId?: string;
  detailId?: string;
  items: ItemInstance[];
  /** Загинуло (СИЛ до нуля, с. 10): лист лишається в бібліотеці як пам'ять, але в групу не повертається. */
  fallen?: { day: number; hexN: number; campaignId: string };
  /** uid станів, покладених у клітинки витримки (с. 11). */
  grit: string[];
  bank: { pips: number; items: ItemInstance[] };
  // Лише для найманця:
  hirelingType?: string;
  wagePerDay?: number;
  employerId?: string;
  attack?: string;
}

export const stat = (v: number): Stat => ({ max: v, current: v });
