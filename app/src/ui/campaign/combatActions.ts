import { log, type Campaign } from '../../core/campaign';
import {
  applyDamage,
  applyToMouse,
  enemyAttack,
  isOver,
  moraleCheck,
  mouseFighter,
  rollAttack,
  scaleFoes,
  spawnEnemies,
  type AttackMode,
  type DamageResult,
  type Fighter,
  type WeaponOption,
} from '../../core/combat';
import { ENEMIES, nextTurn, startCombat, type Combat } from '../../core/initiative';
import type { Mouse } from '../../core/model';
import { createRng, randomSeed } from '../../core/rng';
import { rollCombatWear } from '../../core/usage';
import { getItem } from '../../data/items';
import { itemName } from '../../data/text';
import { CREATURE_TEXT } from '../../data/uk/world';
import { creatureName } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { buryFallen } from './deaths';
import { useMice } from '../../state/mice';

/**
 * Перебіг бою поверх чистого модуля core/combat.ts: стан ворогів живе в кампанії,
 * а ПЗ і атрибути мишенят — на їхніх листах (сховище mice).
 */

export const fighterName = (f: Fighter) =>
  f.creatureId ? `${CREATURE_TEXT[f.creatureId]?.name ?? f.creatureId}${f.name ? ` ${f.name}` : ''}` : f.name;

/** Бійці групи зараз: локальні — з листа, зовнішні — з кампанії. */
export function partyFighters(c: Campaign, mice: Record<string, Mouse>): Fighter[] {
  const ids = (c.combat?.order ?? []).filter((id) => id !== ENEMIES);
  return ids.flatMap((id) => {
    const state = c.combat?.partyState?.[id] ?? 'ok';
    const m = mice[id];
    if (m) return [{ ...mouseFighter(m), state: state === 'ok' && m.str.current > 0 ? 'ok' : state }];
    const e = c.external.find((x) => x.id === id);
    if (!e) return [];
    const stub = { max: 10, current: 10 };
    return [{ id, side: 'party' as const, name: e.name, hp: e.hp, str: stub, dex: { max: e.dex, current: e.dex }, wil: stub, armour: 0, state, external: true }];
  });
}

function describe(r: DamageResult, attacker: string, target: string): string {
  const dice = r.rolls.length > 1 ? `[${r.rolls.join(', ')}]` : `${r.rolls[0]}`;
  const head = `${attacker} → ${target} (${r.label}): ${dice}`;
  const attr = { str: 'СИЛ', dex: 'МОТ', wil: 'ВОЛ' }[r.attr];
  switch (r.outcome) {
    case 'immune':
      return `${head} — звичайна зброя не шкодить, потрібна срібна чи магічна.`;
    case 'scratch':
      return `${head} — захист усе поглинув.`;
    case 'hp':
      return `${head} — −${r.hpLoss} ПЗ.`;
    case 'held':
      return `${head} — −${r.hpLoss} ПЗ, −${r.attrLoss} ${attr}${r.save ? `; перевірка ${attr} к20 = ${r.save.roll}: витримав` : '; гравець робить перевірку на своєму листі'}.`;
    case 'critical':
      return `${head} — −${r.hpLoss} ПЗ, −${r.attrLoss} ${attr}; перевірка к20 = ${r.save?.roll}: КРИТИЧНА ШКОДА, недієздатний.`;
    case 'dead':
      return `${head} — ${attr} до нуля: загибель.`;
    case 'paralysed':
      return `${head} — МОТ до нуля: не може рухатися.`;
    case 'mad':
      return `${head} — ВОЛ до нуля: божевілля.`;
  }
}

/** Переходимо до наступного, хто може діяти; вибулих і «Ворогів» без живих ворогів пропускаємо. */
function advance(c: Combat, party: Fighter[]): Combat {
  let next = nextTurn(c);
  for (let i = 0; i < next.order.length * 2; i++) {
    const id = next.order[next.active];
    const ok = id === ENEMIES ? (next.enemies ?? []).some((e) => e.state === 'ok') : party.find((p) => p.id === id)?.state === 'ok';
    if (ok) return next;
    next = nextTurn(next);
  }
  return next;
}

const withLines = (c: Combat, lines: string[]): Combat => ({ ...c, lines: [...(c.lines ?? []), ...lines].slice(-60) });

/** Почати бій із ворогами зі зустрічі чи кімнати (с. 10). */
export function beginFight(
  campaignId: string,
  memberIds: string[],
  foe: { creatureId: string; variant: number; count?: number },
  surprise: boolean,
  dexSuccess: Record<string, boolean>,
) {
  const rng = createRng(randomSeed());
  let enemies = spawnEnemies(rng, foe.creatureId, foe.variant, foe.count);
  // Без Майстра кількість із таблиці підлаштовуємо під групу (SPEC 6.8); Майстер вирішує сам.
  let scaleNote = '';
  if (foe.count === undefined && useCampaigns.getState().campaigns[campaignId]?.mode === 'oracle') {
    const n = scaleFoes(enemies.length, memberIds.length);
    if (n < enemies.length) {
      scaleNote = `Ворогів за таблицею ${enemies.length}; для групи з ${memberIds.length} — ${n}.`;
      enemies = spawnEnemies(rng, foe.creatureId, foe.variant, n);
    }
  }
  const title = `${creatureName(foe.creatureId, foe.variant)}${enemies.length > 1 ? ` × ${enemies.length}` : ''}`;
  useCampaigns.getState().mutate(campaignId, (c) => {
    const base = startCombat(memberIds, surprise, dexSuccess);
    const combat: Combat = { ...base, enemies, partyState: {}, used: {}, title, lines: [...(scaleNote ? [scaleNote] : []), surprise ? 'Мишенята заскочили ворогів зненацька — ходять першими.' : 'Перевірки МОТ: успішні ходять раніше за ворогів.'] };
    const party = partyFighters({ ...c, combat }, useMice.getState().mice);
    // Якщо першим у черзі хтось вибулий — одразу до наступного.
    const first = combat.order[0];
    const okFirst = first === ENEMIES || party.find((p) => p.id === first)?.state === 'ok';
    return log({ ...c, combat: okFirst ? combat : advance({ ...combat, active: -1 + 0, round: 1 }, party) }, `Бій: ${title}.`, 'fight');
  });
}

/** Перевірка морального духу інших ворогів, коли хтось із них упав чи втік (с. 21). */
function moraleCascade(rng: ReturnType<typeof createRng>, enemies: Fighter[], lines: string[]): Fighter[] {
  return enemies.map((e) => {
    if (e.state !== 'ok') return e;
    const m = moraleCheck(rng, e);
    lines.push(`${fighterName(e)}: моральний дух, к20 = ${m.roll} — ${m.success ? 'тримається' : 'тікає!'}`);
    return m.success ? e : { ...e, state: 'fled' as const };
  });
}

/** Атака мишеняти групи. Для зовнішніх — `fixedTotal`: шкоду кинув гравець на своєму пристрої. */
export function partyAttack(campaignId: string, attackerId: string, targetId: string, weapon: WeaponOption | null, mode: AttackMode, fixedTotal?: number) {
  const rng = createRng(randomSeed());
  useCampaigns.getState().mutate(campaignId, (c) => {
    const combat = c.combat;
    if (!combat?.enemies) return null;
    const mice = useMice.getState().mice;
    const party = partyFighters(c, mice);
    const attacker = party.find((p) => p.id === attackerId);
    const target = combat.enemies.find((e) => e.id === targetId);
    if (!attacker || !target) return null;
    const { rolls, total } = fixedTotal !== undefined ? { rolls: [fixedTotal], total: fixedTotal } : rollAttack(rng, weapon?.die ?? 4, weapon?.uid ? mode : 'impaired', weapon?.dual);
    const label = weapon?.uid ? (weapon.dual ? 'дві легкі' : itemName({ defId: getItem(mice[attackerId]?.items.find((i) => i.uid === weapon.uid)?.defId ?? 'weapon.improvised').id, customName: mice[attackerId]?.items.find((i) => i.uid === weapon.uid)?.customName })) : fixedTotal !== undefined ? 'атака' : 'голі лапи';
    const r = applyDamage(rng, target, total, { attacker: attackerId, label, rolls, magic: weapon?.magic });
    const lines = [describe(r, attacker.name, fighterName(target))];
    let enemies = combat.enemies.map((e) => (e.id === target.id ? r.fighter : e));
    // Моральний дух: уперше поранений атрибут (с. 21).
    if (r.attrLoss > 0 && r.fighter.state === 'ok' && !target.bloodied) {
      const m = moraleCheck(rng, r.fighter);
      lines.push(`${fighterName(target)}: моральний дух, к20 = ${m.roll} — ${m.success ? 'тримається' : 'тікає!'}`);
      if (!m.success) enemies = enemies.map((e) => (e.id === target.id ? { ...e, state: 'fled' as const } : e));
    }
    if (r.fighter.state !== 'ok' || enemies.find((e) => e.id === target.id)?.state === 'fled') {
      enemies = moraleCascade(rng, enemies, lines);
    }
    const used = { ...(combat.used ?? {}) };
    if (weapon?.uid) used[attackerId] = [...new Set([...(used[attackerId] ?? []), weapon.uid])];
    let next: Combat = withLines({ ...combat, enemies, used }, lines);
    if (isOver(enemies)) next = withLines(next, ['Ворогів більше немає — бій виграно!']);
    else next = advance(next, party);
    return log({ ...c, combat: next }, lines.join(' '), 'fight');
  });
}

/** Хід ворогів: кожен, хто стоїть, атакує випадкове мишеня. Шкода одразу йде на листи. */
export function enemiesTurn(campaignId: string) {
  const rng = createRng(randomSeed());
  const micePatch: { id: string; f: Fighter; injured: boolean }[] = [];
  const extPatch: Record<string, number> = {};
  useCampaigns.getState().mutate(campaignId, (c) => {
    const combat = c.combat;
    if (!combat?.enemies) return null;
    const mice = useMice.getState().mice;
    let party = partyFighters(c, mice);
    const lines: string[] = [];
    const used = { ...(combat.used ?? {}) };
    const partyState = { ...(combat.partyState ?? {}) };
    for (const e of combat.enemies) {
      const r = enemyAttack(rng, e, party);
      if (!r) continue;
      const target = party.find((p) => p.id === r.target)!;
      lines.push(describe(r, fighterName(e), target.name));
      party = party.map((p) => (p.id === r.target ? r.fighter : p));
      if (r.fighter.state !== 'ok') partyState[r.target] = r.fighter.state;
      if (target.external) {
        extPatch[target.id] = r.fighter.hp.current;
        if (r.attrLoss) lines.push(`${target.name}: на листі гравця −${r.attrLoss} ${r.attr === 'str' ? 'СИЛ' : r.attr === 'dex' ? 'МОТ' : 'ВОЛ'} і перевірка.`);
      } else {
        micePatch.push({ id: r.target, f: r.fighter, injured: r.outcome === 'critical' });
        // Удар по обладунку — обладунок «використано» для кидка на витрату.
        if (r.absorbed > 0) {
          const armour = mice[r.target]?.items.filter((i) => getItem(i.defId).category === 'armour').map((i) => i.uid) ?? [];
          used[r.target] = [...new Set([...(used[r.target] ?? []), ...armour])];
        }
      }
    }
    if (!lines.length) lines.push('Вороги не можуть атакувати.');
    if (party.every((p) => p.state !== 'ok')) lines.push('Уся група вибула з бою…');
    const external = c.external.map((x) => (x.id in extPatch ? { ...x, hp: { ...x.hp, current: extPatch[x.id] } } : x));
    const next = advance(withLines({ ...combat, used, partyState }, lines), party);
    return log({ ...c, external, combat: next }, lines.join(' '), 'fight');
  });
  const ms = useMice.getState();
  for (const p of micePatch) ms.mutate(p.id, (m) => applyToMouse(m, p.f, p.injured, () => crypto.randomUUID()));
  buryFallen(campaignId);
}

/** Пропустити хід (закляття, втеча, трюк — описуєте самі). */
export function skipTurn(campaignId: string, who: string) {
  useCampaigns.getState().mutate(campaignId, (c) => {
    if (!c.combat) return null;
    const party = partyFighters(c, useMice.getState().mice);
    return { ...c, combat: advance(withLines(c.combat, [`${who}: інша дія.`]), party) };
  });
}

/** Кінець бою: кидки на витрату за використані предмети (с. 8) — одразу на листах. */
export function endFight(campaignId: string): string[] {
  const c = useCampaigns.getState().campaigns[campaignId];
  const combat = c?.combat;
  if (!combat) return [];
  const rng = createRng(randomSeed());
  const ms = useMice.getState();
  const lines: string[] = [];
  for (const [mouseId, uids] of Object.entries(combat.used ?? {})) {
    const m = ms.mice[mouseId];
    if (!m) continue;
    const list = m.items.filter((i) => uids.includes(i.uid)).map((item) => ({ item, def: getItem(item.defId) }));
    const res = rollCombatWear(rng, list);
    ms.mutate(mouseId, (x) => {
      let items = x.items;
      for (const r of res) items = r.result.item ? items.map((i) => (i.uid === r.uid ? r.result.item! : i)) : items.filter((i) => i.uid !== r.uid);
      return { ...x, items };
    });
    for (const r of res) {
      const it = list.find((x) => x.item.uid === r.uid)!.item;
      lines.push(`${m.name}: ${itemName(it)} — ${r.roll === null ? 'завжди' : `к6 = ${r.roll}`}, ${r.result.destroyed ? 'знищено' : r.result.depleted ? 'вичерпано' : r.marked ? 'позначка витрати' : 'ціле'}`);
    }
  }
  const fled = (combat.enemies ?? []).filter((e) => e.state === 'fled').length;
  const down = (combat.enemies ?? []).filter((e) => e.state === 'dead' || e.state === 'down').length;
  useCampaigns.getState().mutate(campaignId, (x) =>
    log({ ...x, combat: null }, `Бій завершено: переможено ${down}, утекло ${fled}. ${lines.join('; ')}`.trim(), 'fight'),
  );
  return lines;
}
