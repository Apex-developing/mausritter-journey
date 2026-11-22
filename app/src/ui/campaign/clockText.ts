import { log, rollEncounterEntry, type Campaign, type LogKind } from '../../core/campaign';
import type { Rng } from '../../core/rng';
import type { ClockEvent } from '../../core/clock';
import type { Watch as SceneWatch, Weather } from '../../map/MapScene';
import { BAD_WEATHER } from '../../data/world';
import { encounterText, wt } from '../../data/worldText';
import type { Encounter } from '../../core/sitegen';
import { giveCondition } from './partyNeeds';

export const WATCH_NAMES = ['Ранок', 'День', 'Вечір', 'Ніч'];
export const SEASON_NAMES: Record<string, string> = { spring: 'Весна', summer: 'Літо', autumn: 'Осінь', winter: 'Зима' };

/** Погода з таблиці с. 21 → ефект на мапі (SPEC 8.3). */
export function sceneWeather(weatherId: string): Weather {
  if (['weather.winter.1', 'weather.winter.2'].includes(weatherId)) return 'snow';
  if (['weather.spring.1', 'weather.summer.1', 'weather.autumn.1'].includes(weatherId)) return 'storm';
  if (['weather.spring.2', 'weather.autumn.2', 'weather.autumn.4'].includes(weatherId)) return 'rain';
  return 'clear';
}

export const sceneWatch = (c: Campaign) => c.clock.watch as SceneWatch;

/** Хід у годиннику рахується з нуля (0..35), людям показуємо 1..36. */
export function clockLine(c: Campaign): string {
  const k = c.clock;
  return `День ${k.day} · ${WATCH_NAMES[k.watch]} · хід ${k.turn + 1}/36 · ${SEASON_NAMES[k.season]}: ${wt(k.weatherId)}`;
}

/** Подія годинника → рядок для журналу й підказки; зустріч розгортаємо з таблиці. */
export function eventText(e: ClockEvent, entry?: Encounter | null): string | null {
  switch (e.kind) {
    case 'newDay':
      return `Настав день ${e.day}.`;
    case 'weather':
      return `Погода (2к6 = ${e.roll}): ${wt(e.weatherId)}${BAD_WEATHER.has(e.weatherId) ? '. Погано для подорожі: за кожну варту в дорозі — перевірка СИЛ або Виснажений.' : '.'}`;
    case 'remindExhausted':
      return 'Минула доба без варти відпочинку — покладіть мишенятам стан Виснажений.';
    case 'remindHungry':
      return 'Минула доба без їжі — покладіть мишенятам стан Голодний.';
    case 'encounter':
      return `Зустріч (к6 = ${e.roll}, о ${e.hour}-й годині варти)${entry ? `: ${encounterText(entry)}` : ''}.`;
    case 'omen':
      return `Знамення (к6 = ${e.roll}): ознаки чи натяки на зустріч${entry ? ` — ${encounterText(entry)}` : ''}.`;
    case 'quiet':
      return null;
    case 'siteEncounterCheck':
      return 'Минуло 3 ходи — час кинути на зустріч.';
    case 'lightUsage':
      return 'Минуло 6 ходів зі світлом — позначте витрату на смолоскипах чи ліхтарі.';
  }
}

/** Подія годинника → тип запису журналу. */
const EVENT_KIND: Record<ClockEvent['kind'], LogKind> = {
  newDay: 'time',
  weather: 'time',
  remindExhausted: 'camp',
  remindHungry: 'camp',
  encounter: 'fight',
  omen: 'find',
  quiet: 'time',
  siteEncounterCheck: 'time',
  lightUsage: 'time',
};

/** Застосувати події годинника: записати в журнал і повернути тексти для підказки. */
export function applyEvents(
  c: Campaign,
  events: ClockEvent[],
  rng: Rng,
): { campaign: Campaign; texts: string[]; encounters: Encounter[] } {
  let next = c;
  const texts: string[] = [];
  const encounters: Encounter[] = [];
  for (const e of events) {
    const entry = e.kind === 'encounter' || e.kind === 'omen' ? rollEncounterEntry(next, rng) : null;
    // Справжня зустріч (к6 = 1) відкриває панель зустрічі; знамення — лише текст.
    if (e.kind === 'encounter' && entry) encounters.push(entry);
    let t = eventText(e, entry);
    // Стан кладемо одразу на листи (с. 11), а не просимо гравця зробити це вручну.
    if (e.kind === 'remindHungry' || e.kind === 'remindExhausted') {
      const hungry = e.kind === 'remindHungry';
      const names = giveCondition(next, hungry ? 'condition.hungry' : 'condition.exhausted');
      const what = hungry ? 'Минула доба без їжі' : 'Минула доба без варти відпочинку';
      const state = hungry ? 'Голодний' : 'Виснажений';
      t = names.length ? `${what}: стан ${state} — ${names.join(', ')} (розмістіть його в інвентарі).` : `${what}.`;
    }
    if (!t) continue;
    texts.push(t);
    next = log(next, t, EVENT_KIND[e.kind]);
  }
  return { campaign: next, texts, encounters };
}

