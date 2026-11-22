import type { Campaign, LogEntry, LogKind } from '../../core/campaign';
import { siteVisited } from './nextStep';

/** Фільтри журналу: кожен — кілька типів записів. Поворотні миті (story) видно завжди. */
export type JournalFilter = 'all' | 'travel' | 'find' | 'fight' | 'camp' | 'roll';

export const FILTERS: { key: JournalFilter; label: string; kinds: LogKind[] }[] = [
  { key: 'all', label: 'Усе', kinds: [] },
  { key: 'travel', label: 'Шлях', kinds: ['travel', 'time'] },
  { key: 'find', label: 'Знахідки', kinds: ['find'] },
  { key: 'fight', label: 'Зустрічі', kinds: ['fight'] },
  { key: 'camp', label: 'Табір і місто', kinds: ['camp', 'town'] },
  { key: 'roll', label: 'Кидки', kinds: ['roll'] },
];

/** Записи до фази D не мають типу — впізнаємо їх за початком тексту (його писав сам застосунок). */
const GUESS: [RegExp, LogKind][] = [
  [/^(Пригода почалася|До групи приєдналися|Нова група|Пролог|Квест виконано|Історія триває)|загинуло\.$/, 'story'],
  [/^(Бій|Зустріч|Обмін у дорозі|Найманець)/, 'fight'],
  [/^(Дослідили|Знайдено таємний|Знамення|Здобич)/, 'find'],
  [/^(Група перейшла|Група увійшла|Група вийшла|Гекс \d+ перекинуто)/, 'travel'],
  [/^(Група поїла|Відпочинок|Короткий|Тривалий|Повний|Минула доба)/, 'camp'],
  [/^(Ночівля|Страва в корчмі|Продано)|шукає найманців|найняв/, 'town'],
  [/^(Настав день|Погода|Настала нова пора|Минуло \d+ ход)/, 'time'],
];

export function logKind(e: LogEntry): LogKind {
  if (e.kind) return e.kind;
  return GUESS.find(([re]) => re.test(e.text))?.[1] ?? 'roll';
}

export interface JournalLine {
  entry: LogEntry;
  kind: LogKind;
  /** Назва варти, коли вона змінилася від попереднього рядка цього дня. */
  watch?: number;
}

export interface JournalDay {
  /** 0 — записи без дня (найперші версії застосунку). */
  day: number;
  lines: JournalLine[];
}

/** Журнал як оповідь: від початку до сьогодні, по днях, з позначкою варти там, де вона змінюється. */
export function journalDays(log: LogEntry[], o: { filter: JournalFilter; gm: boolean }): JournalDay[] {
  const kinds = FILTERS.find((f) => f.key === o.filter)?.kinds ?? [];
  const days: JournalDay[] = [];
  let lastWatch: number | undefined;
  for (const entry of log) {
    if (entry.secret && !o.gm) continue;
    const kind = logKind(entry);
    if (kinds.length && kind !== 'story' && !kinds.includes(kind)) continue;
    const day = entry.day ?? 0;
    let group = days[days.length - 1];
    if (!group || group.day !== day) {
      group = { day, lines: [] };
      days.push(group);
      lastWatch = undefined;
    }
    const watch = entry.watch !== undefined && entry.watch !== lastWatch ? entry.watch : undefined;
    lastWatch = entry.watch ?? lastWatch;
    group.lines.push({ entry, kind, watch });
  }
  return days;
}

export interface AdventureStats {
  days: number;
  hexes: number;
  sites: number;
  rumours: number;
  fights: number;
  fallen: number;
}

/** Підсумок пригоди для фінальних екранів: що група встигла за весь час. */
export function adventureStats(c: Campaign): AdventureStats {
  return {
    days: c.clock.day,
    hexes: Object.values(c.hexes).filter((h) => h.state === 'revealed').length,
    sites: c.world.sites.filter((x) => siteVisited(c, x.id)).length,
    rumours: c.rumoursHeard.length,
    fights: c.log.filter((e) => logKind(e) === 'fight' && e.text.startsWith('Бій:')).length,
    fallen: c.fallen?.length ?? 0,
  };
}

/** Поворотні миті пригоди — короткий переказ для фінального екрана. */
export const storyMoments = (c: Campaign) => c.log.filter((e) => !e.secret && logKind(e) === 'story');
