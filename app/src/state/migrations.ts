import type { Mouse } from '../core/model';

/**
 * Версії формату мишеняти. Документ у базі й у файлі експорту несе
 * `schemaVersion`; старі документи проходять ланцюжок міграцій до поточної.
 * Додаючи поле в Mouse: підніміть MOUSE_SCHEMA і допишіть крок у MIGRATIONS.
 */
export const MOUSE_SCHEMA = 1;

type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** MIGRATIONS[n] переводить документ з версії n у n + 1. */
const MIGRATIONS: Record<number, Migration> = {
  // 1: (d) => ({ ...d, newField: default }),
};

export function migrateMouse(data: unknown, fromVersion: number): Mouse {
  if (fromVersion > MOUSE_SCHEMA) {
    throw new Error('Мишеня збережене новішою версією застосунку — оновіть застосунок.');
  }
  let d = data as Record<string, unknown>;
  for (let v = fromVersion; v < MOUSE_SCHEMA; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Немає міграції з версії ${v}`);
    d = step(d);
  }
  return d as unknown as Mouse;
}

/** Формат файлу для перенесення мишеняти між пристроями (SPEC 2.4). */
export const FILE_FORMAT = 'mausritter-journey/mouse';

export interface MouseFile {
  format: typeof FILE_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  mouse: Mouse;
  hirelings: Mouse[];
}

export function toFile(mouse: Mouse, hirelings: Mouse[]): MouseFile {
  return { format: FILE_FORMAT, schemaVersion: MOUSE_SCHEMA, exportedAt: new Date().toISOString(), mouse, hirelings };
}

export function parseFile(text: string): { mouse: Mouse; hirelings: Mouse[] } {
  let raw: Partial<MouseFile>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Це не файл мишеняти: не вдалося прочитати JSON.');
  }
  if (raw.format !== FILE_FORMAT || typeof raw.schemaVersion !== 'number' || !raw.mouse) {
    throw new Error('Це не файл мишеняти Mausritter Journey.');
  }
  return {
    mouse: migrateMouse(raw.mouse, raw.schemaVersion),
    hirelings: (raw.hirelings ?? []).map((h) => migrateMouse(h, raw.schemaVersion!)),
  };
}
