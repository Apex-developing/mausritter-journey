/**
 * Інвентар як сітка з формами карток (SPEC 5.1).
 *
 *         кол.0        кол.1   кол.2 кол.3 кол.4
 * ряд 0   Домін. лапа  Тіло    1     2     3
 * ряд 1   Інша лапа    Тіло    4     5     6
 *
 * Найманець (с. 14): «два для лап, два для тіла, два запакованих» —
 * кол.0 — лапи, кол.1 — тіло, кол.2 — рюкзак.
 */

export type Zone = 'paw' | 'body' | 'pack' | 'grit';

export interface Shape {
  w: 1 | 2;
  h: 1 | 2;
}

export interface Cell {
  col: number;
  row: number;
}

export interface GridLayout {
  cols: number;
  rows: number;
  /** Зона для кожної колонки. */
  zoneOfCol: Zone[];
}

export const PLAYER_GRID: GridLayout = {
  cols: 5,
  rows: 2,
  zoneOfCol: ['paw', 'body', 'pack', 'pack', 'pack'],
};

export const HIRELING_GRID: GridLayout = {
  cols: 3,
  rows: 2,
  zoneOfCol: ['paw', 'body', 'pack'],
};

/** Мінімум, який потрібен сітці про предмет. */
export interface Placeable {
  uid: string;
  shape: Shape;
  allowedZones: readonly Zone[];
  cell: Cell | null; // null — поза сіткою (банк, підлога, перевантаження)
}

/** Усі клітинки, які покриває картка з лівим верхнім кутом у `at`. */
export function coveredCells(shape: Shape, at: Cell): Cell[] {
  const out: Cell[] = [];
  for (let dc = 0; dc < shape.w; dc++) {
    for (let dr = 0; dr < shape.h; dr++) out.push({ col: at.col + dc, row: at.row + dr });
  }
  return out;
}

export function zoneAt(grid: GridLayout, cell: Cell): Zone | null {
  if (cell.col < 0 || cell.row < 0 || cell.col >= grid.cols || cell.row >= grid.rows) return null;
  return grid.zoneOfCol[cell.col];
}

export type PlaceError = 'out-of-grid' | 'zone-not-allowed' | 'occupied';

/**
 * Чи можна покласти `item` так, щоб лівий верхній кут був у `at`.
 * Сам предмет при перевірці ігнорується — так працює переміщення.
 */
export function checkPlace(
  grid: GridLayout,
  items: readonly Placeable[],
  item: Pick<Placeable, 'uid' | 'shape' | 'allowedZones'>,
  at: Cell,
): PlaceError | null {
  const cells = coveredCells(item.shape, at);
  for (const c of cells) {
    const zone = zoneAt(grid, c);
    if (zone === null) return 'out-of-grid';
    if (!item.allowedZones.includes(zone)) return 'zone-not-allowed';
  }
  const taken = occupancy(items, item.uid);
  for (const c of cells) if (taken.has(cellKey(c))) return 'occupied';
  return null;
}

export const cellKey = (c: Cell) => `${c.col}:${c.row}`;

/** Мапа «клітинка → uid» для всіх предметів у сітці, крім `ignoreUid`. */
export function occupancy(items: readonly Placeable[], ignoreUid?: string): Map<string, string> {
  const taken = new Map<string, string>();
  for (const it of items) {
    if (!it.cell || it.uid === ignoreUid) continue;
    for (const c of coveredCells(it.shape, it.cell)) taken.set(cellKey(c), it.uid);
  }
  return taken;
}

/** Перша вільна позиція для предмета (зліва направо, згори вниз) у дозволених зонах. */
export function firstFreeCell(
  grid: GridLayout,
  items: readonly Placeable[],
  item: Pick<Placeable, 'uid' | 'shape' | 'allowedZones'>,
  prefer: Zone[] = ['pack', 'body', 'paw'],
): Cell | null {
  for (const zone of prefer) {
    for (let col = 0; col < grid.cols; col++) {
      if (grid.zoneOfCol[col] !== zone) continue;
      for (let row = 0; row < grid.rows; row++) {
        if (checkPlace(grid, items, item, { col, row }) === null) return { col, row };
      }
    }
  }
  return null;
}

/** Предмет «у вжитку» — у лапах або на тілі (Правила, с. 8). */
export function isEquipped(grid: GridLayout, item: Placeable): boolean {
  if (!item.cell) return false;
  const zone = zoneAt(grid, item.cell);
  return zone === 'paw' || zone === 'body';
}
