import type { Encounter, Treasure } from '../core/sitegen';
import type { Rumour, Settlement, World } from '../core/worldgen';
import { toPixel } from '../core/hex';
import { itemText, kinText } from './text';
import { INHABITANT_GENDER, RUMOUR_PROSE, STRUCTURE_CASES, directionText, genderOf, he, lower, questProse, seeks, settled } from './uk/prose';
import { CREATURE_TEXT, WORLD_TEXT, agree, stripQuestion } from './uk/world';

/** Текст за ідентифікатором рядка таблиці світу. */
export const wt = (id?: string) => (id ? WORLD_TEXT[id] ?? id : '');

export function settlementName(s: Settlement): string {
  return agree(wt(s.nameIds[0]), wt(s.nameIds[1]));
}

export function tavernName(s: Settlement): string | null {
  return s.tavern ? `«${agree(wt(s.tavern.aId), wt(s.tavern.bId))}»` : null;
}

export function treasureText(t: Treasure): string {
  switch (t.kind) {
    case 'pips':
      return `${t.amount} зерняток`;
    case 'spell':
      return `Рунічний камінь «${itemText(t.itemId).name}»`;
    case 'sword': {
      const base = `Магічний меч (${wt(`sword.class.${t.weaponClass}`)}): ${wt(`sword.${t.swordN}`)}`;
      return t.curse
        ? `${base}. Проклятий: ${wt(`curse.${t.curse.n}`).toLowerCase()}. Зняти: ${wt(`curse.cure.${t.curse.cure}`).toLowerCase()}`
        : base;
    }
    default:
      return wt(`treasure.${t.kind}.${t.n}`);
  }
}

export function creatureName(id: string, variant?: number): string {
  const c = CREATURE_TEXT[id];
  if (!c) return id;
  return variant ? `${c.name}: ${c.variants[variant - 1]}` : c.name;
}

export function encounterText(e: Encounter): string {
  return `${creatureName(e.creatureId, e.variant)} — ${wt(e.activityId)}`;
}

/** Номер рядка з ідентифікатора: `site.structure.12` → 12. */
const rowN = (id?: string) => Number(id?.split('.').pop());

function structure(id?: string) {
  const n = rowN(id);
  const nom = wt(id);
  return { nom: lower(nom), gen: STRUCTURE_CASES[n]?.gen ?? `місця «${nom}»`, loc: STRUCTURE_CASES[n]?.loc ?? `у місці «${nom}»` };
}
const inhabitants = (id?: string) => ({ text: lower(wt(id)), g: INHABITANT_GENDER[rowN(id)] ?? ('pl' as const) });

/** «Там, де стара боброва гребля» — орієнтир без відмінювання назви. */
const whereText = (w: World, hexN: number) => lower(wt(w.hexes[hexN - 1]?.landmarkId));

export function rumourText(w: World, r: Rumour): string {
  const where = whereText(w, r.hexN);
  if (r.kind === 'site') {
    const st = structure(r.structureId);
    const inh = inhabitants(r.inhabitantsId);
    return RUMOUR_PROSE.site(r.n - 1, where, st.nom, st.loc, inh.text, inh.g, lower(wt(r.seekingId)));
  }
  if (r.kind === 'settlement') return RUMOUR_PROSE.settlement(r.n, settlementName(w.settlements[r.settlement!]), lower(wt(r.eventId)));
  return RUMOUR_PROSE.landmark(r.n, where, lower(stripQuestion(wt(r.detailId))));
}

/** Сторона світу від дому до гекса. */
function placeText(w: World, hexN: number): string {
  const h = w.hexes[hexN - 1];
  const a = toPixel(w.hexes[0], 1);
  const b = toPixel(h, 1);
  return `гекс ${hexN}, ${directionText(b.x - a.x, b.y - a.y)}`;
}

/** Квест однією історією: гачок с. 25 + головна локація + замовник із дому. */
export function questText(w: World): string {
  const q = w.quest;
  const main = w.sites.find((s) => s.main)!;
  const home = settlementName(w.settlements[0]);
  if (q.creatureId.startsWith('hook66.')) return legacyQuestText(w, home, main);
  const st = structure(main.structureId);
  const inh = inhabitants(main.inhabitantsId);
  return questProse({
    hook: rowN(q.hookId),
    home,
    giver: wt(q.creatureId),
    giverG: genderOf(q.creatureId),
    detail: wt(q.problemId),
    detailG: genderOf(q.problemId),
    structGen: st.gen,
    structLoc: st.loc,
    place: placeText(w, main.hexN),
    inh: inh.text,
    inhG: inh.g,
    seeking: lower(wt(main.seekingId)),
    complication: wt(q.complicationId),
  });
}

/** Світи, згенеровані до версії зі зв'язним квестом (к66 × 3). */
function legacyQuestText(w: World, home: string, main: World['sites'][number]): string {
  const q = w.quest;
  return (
    `${wt(q.hookId)}. Замовник у поселенні ${home}: ${wt(q.creatureId).toLowerCase()} — ${wt(q.problemId).toLowerCase()}. ` +
    `Ускладнення: ${wt(q.complicationId).toLowerCase()}. ` +
    `Сліди ведуть до ${structure(main.structureId).gen} (${placeText(w, main.hexN)}).`
  );
}

/** Опис поселення абзацами: влада, звичаї, що тут є, чим живуть, що відбувається. */
export function settlementLines(st: Settlement): string[] {
  const people = kinText(st.kinId).people;
  const lines = [
    `${wt(st.govId)}. Тутешні ${people} ${lower(wt(st.inhabitantsId))}.`,
    `Тут є ${st.featureIds.map((f) => lower(wt(f))).join(' і ')}. Чим живуть: ${st.industryIds.map((f) => lower(wt(f))).join('; ')}.`,
  ];
  // У домі замовника «подія» — це сам квест, тож випадкову подію не показуємо.
  if (!st.questGiver) lines.push(`Коли ви приходите: ${lower(wt(st.eventId))}.`);
  return lines;
}

/** Опис локації: що сталося — всім; хто там і чого шукає — лише Майстрові. */
export function siteLines(site: { ruinId: string; inhabitantsId: string; seekingId: string; secretId: string }): { told: string; secret: string } {
  const inh = inhabitants(site.inhabitantsId);
  return {
    told: `${wt(site.ruinId)}.`,
    secret: `Тепер тут ${settled(inh.g)} ${inh.text}; ${he(inh.g)} ${seeks(inh.g)} ${lower(wt(site.seekingId))}. Таємниця: ${lower(wt(site.secretId))}.`,
  };
}
