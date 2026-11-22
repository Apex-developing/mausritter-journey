import Dexie, { type EntityTable } from 'dexie';

/**
 * Локальне сховище (SPEC 7). Без бекенду: усе живе в IndexedDB цього браузера.
 *
 * - mice: бібліотека мишенят (окремо від кампаній);
 * - campaigns: кампанії з мапою, трекером і копіями мишенят;
 * - settings: дрібні налаштування й стан прототипів (ключ → значення).
 *
 * Документи зберігаються цілком (JSON), тому міграції — це функції над
 * документом за `schemaVersion`, а не зміни індексів.
 */

export interface StoredDoc {
  id: string;
  schemaVersion: number;
  updatedAt: string;
  data: unknown;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export class MrDb extends Dexie {
  mice!: EntityTable<StoredDoc, 'id'>;
  campaigns!: EntityTable<StoredDoc, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor(name = 'mausritter-journey') {
    super(name);
    this.version(1).stores({
      mice: 'id, updatedAt',
      campaigns: 'id, updatedAt',
      settings: 'key',
    });
  }
}

export const db = new MrDb();

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const row = await db.settings.get(key);
  return row?.value as T | undefined;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

/**
 * Відкладене збереження: багато змін поспіль (перетягування, клацання по
 * крапках витрати) пишуться одним записом через ~300 мс тиші.
 */
export function debouncedSaver<T>(save: (value: T) => Promise<void>, delayMs = 300) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: T | undefined;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (pending !== undefined) {
      const v = pending;
      pending = undefined;
      void save(v);
    }
  };
  // Застосунок згортають — пишемо негайно, бо iOS може вбити вкладку.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
  return {
    schedule(value: T) {
      pending = value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    /** Забути незбережене (мишеня видалено — запізнілий запис його б «воскресив»). */
    cancel() {
      if (timer) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
