import { create } from 'zustand';
import type { GeneratedMouse } from '../core/character';
import type { Mouse } from '../core/model';
import { db, debouncedSaver } from './db';
import { MOUSE_SCHEMA, migrateMouse } from './migrations';

/**
 * Бібліотека мишенят (SPEC 6.1, 7): гравці й найманці в одній таблиці `mice`.
 * Кожна зміна йде через `mutate` — вона кладе попередню версію в історію
 * (для «Скасувати») і планує відкладене збереження саме цього мишеняти.
 */

const UNDO_LIMIT = 50;

interface MiceState {
  hydrated: boolean;
  mice: Record<string, Mouse>;
  activeId: string | null;
  past: Record<string, Mouse[]>;
  hydrate(): Promise<void>;
  addGenerated(g: GeneratedMouse): string;
  /** Додати готове мишеня (найманця) без зміни активного. */
  addMouse(m: Mouse): void;
  select(id: string | null): void;
  remove(id: string): Promise<void>;
  mutate(id: string, fn: (m: Mouse) => Mouse | null): boolean;
  undo(id: string): void;
}

const savers = new Map<string, ReturnType<typeof debouncedSaver<Mouse>>>();

function save(m: Mouse) {
  let s = savers.get(m.id);
  if (!s) {
    s = debouncedSaver<Mouse>(async (mouse) => {
      await db.mice.put({ id: mouse.id, schemaVersion: MOUSE_SCHEMA, updatedAt: new Date().toISOString(), data: mouse });
    });
    savers.set(m.id, s);
  }
  s.schedule(m);
}

const ACTIVE_KEY = 'mr.activeMouse';

export const useMice = create<MiceState>((set, get) => ({
  hydrated: false,
  mice: {},
  activeId: null,
  past: {},

  hydrate() {
    // Один раз за життя сторінки: повторний виклик (StrictMode, кілька екранів)
    // не повинен перезаписати зміни, зроблені після першого читання.
    hydrating ??= load();
    return hydrating;
  },

  addGenerated({ mouse, hirelings }) {
    const mice = { ...get().mice };
    // Той самий преген можна взяти кілька разів — кожна копія отримує власний id.
    const suffix = Date.now().toString(36);
    const id = mice[mouse.id] ? `${mouse.id}-${suffix}` : mouse.id;
    const m = { ...mouse, id };
    mice[id] = m;
    save(m);
    for (const h of hirelings) {
      const hid = mice[h.id] ? `${h.id}-${suffix}` : h.id;
      const hm = { ...h, id: hid, employerId: id };
      mice[hid] = hm;
      save(hm);
    }
    set({ mice });
    get().select(id);
    return id;
  },

  addMouse(m) {
    set({ mice: { ...get().mice, [m.id]: m } });
    save(m);
  },

  select(id) {
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      /* ок */
    }
    set({ activeId: id });
  },

  async remove(id) {
    const { mice, past, activeId } = get();
    const next = { ...mice };
    const doomed = [id, ...Object.values(mice).filter((m) => m.employerId === id).map((m) => m.id)];
    for (const d of doomed) {
      delete next[d];
      savers.get(d)?.cancel();
      savers.delete(d);
    }
    const nextPast = { ...past };
    delete nextPast[id];
    set({ mice: next, past: nextPast, activeId: activeId === id ? null : activeId });
    await db.mice.bulkDelete(doomed);
  },

  mutate(id, fn) {
    const cur = get().mice[id];
    if (!cur) return false;
    const next = fn(cur);
    if (!next || next === cur) return false;
    const history = [...(get().past[id] ?? []), cur].slice(-UNDO_LIMIT);
    set({ mice: { ...get().mice, [id]: next }, past: { ...get().past, [id]: history } });
    save(next);
    return true;
  },

  undo(id) {
    const history = get().past[id];
    if (!history?.length) return;
    const prev = history[history.length - 1];
    set({ mice: { ...get().mice, [id]: prev }, past: { ...get().past, [id]: history.slice(0, -1) } });
    save(prev);
  },
}));


let hydrating: Promise<void> | null = null;

async function load() {
  const rows = await db.mice.toArray();
  const mice: Record<string, Mouse> = {};
  for (const r of rows) {
    try {
      mice[r.id] = migrateMouse(r.data, r.schemaVersion);
    } catch (e) {
      console.error('Не вдалося прочитати мишеня', r.id, e);
    }
  }
  let activeId: string | null = null;
  try {
    activeId = localStorage.getItem(ACTIVE_KEY);
  } catch {
    /* немає доступу — не страшно */
  }
  useMice.setState({ mice, hydrated: true, activeId: activeId && mice[activeId] ? activeId : null });
}

export const playersOf = (mice: Record<string, Mouse>) =>
  Object.values(mice).filter((m) => m.kind === 'player');

export const hirelingsOf = (mice: Record<string, Mouse>, employerId: string) =>
  Object.values(mice).filter((m) => m.employerId === employerId && !m.fallen);
