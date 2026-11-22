import { create } from 'zustand';
import { CAMPAIGN_SCHEMA, migrateCampaign, type Campaign } from '../core/campaign';
import { db, debouncedSaver } from './db';

/**
 * Кампанії (SPEC 7): та сама схема, що й для мишенят — `mutate` з історією
 * для «Скасувати» і відкладеним записом у таблицю `campaigns`.
 */

const UNDO_LIMIT = 30;
const ACTIVE_KEY = 'mr.activeCampaign';

interface CampaignsState {
  hydrated: boolean;
  campaigns: Record<string, Campaign>;
  activeId: string | null;
  past: Record<string, Campaign[]>;
  hydrate(): Promise<void>;
  add(c: Campaign): void;
  select(id: string | null): void;
  remove(id: string): Promise<void>;
  mutate(id: string, fn: (c: Campaign) => Campaign | null): boolean;
  undo(id: string): void;
}

const savers = new Map<string, ReturnType<typeof debouncedSaver<Campaign>>>();
function save(c: Campaign) {
  let s = savers.get(c.id);
  if (!s) {
    s = debouncedSaver<Campaign>(async (v) => {
      await db.campaigns.put({ id: v.id, schemaVersion: CAMPAIGN_SCHEMA, updatedAt: new Date().toISOString(), data: v });
    }, 500);
    savers.set(c.id, s);
  }
  s.schedule(c);
}

let hydrating: Promise<void> | null = null;

export const useCampaigns = create<CampaignsState>((set, get) => ({
  hydrated: false,
  campaigns: {},
  activeId: null,
  past: {},

  hydrate() {
    hydrating ??= (async () => {
      const rows = await db.campaigns.toArray();
      const campaigns: Record<string, Campaign> = {};
      for (const r of rows) {
        if (r.schemaVersion > CAMPAIGN_SCHEMA) continue; // з новішої версії застосунку — не чіпаємо
        campaigns[r.id] = migrateCampaign(r.data, r.schemaVersion);
      }
      let activeId: string | null = null;
      try {
        activeId = localStorage.getItem(ACTIVE_KEY);
      } catch {
        /* ок */
      }
      set({ campaigns, hydrated: true, activeId: activeId && campaigns[activeId] ? activeId : null });
    })();
    return hydrating;
  },

  add(c) {
    set({ campaigns: { ...get().campaigns, [c.id]: c } });
    save(c);
    get().select(c.id);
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
    const next = { ...get().campaigns };
    delete next[id];
    savers.get(id)?.cancel();
    savers.delete(id);
    set({ campaigns: next, activeId: get().activeId === id ? null : get().activeId });
    await db.campaigns.delete(id);
  },

  mutate(id, fn) {
    const cur = get().campaigns[id];
    if (!cur) return false;
    const next = fn(cur);
    if (!next || next === cur) return false;
    const history = [...(get().past[id] ?? []), cur].slice(-UNDO_LIMIT);
    set({ campaigns: { ...get().campaigns, [id]: next }, past: { ...get().past, [id]: history } });
    save(next);
    return true;
  },

  undo(id) {
    const h = get().past[id];
    if (!h?.length) return;
    const prev = h[h.length - 1];
    set({ campaigns: { ...get().campaigns, [id]: prev }, past: { ...get().past, [id]: h.slice(0, -1) } });
    save(prev);
  },
}));
