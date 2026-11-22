import { log, type Campaign } from '../../core/campaign';
import type { Mouse } from '../../core/model';
import { addCondition, eatMeal, hasCondition, removeCondition } from '../../core/needs';
import { itemText } from '../../data/text';
import { useCampaigns } from '../../state/campaigns';
import { hirelingsOf, useMice } from '../../state/mice';

/** Усі локальні мишенята групи разом із найманцями. */
export function partyMice(c: Campaign, mice: Record<string, Mouse>): Mouse[] {
  return c.playerIds.flatMap((id) => (mice[id] ? [mice[id], ...hirelingsOf(mice, id)] : []));
}

const usesLeft = (n: number) => (n === 1 ? '1 витрата' : `${n} витрати`);

/**
 * «Поїсти» (с. 11): кожне мишеня списує одну витрату власної їжі й знімає стан Голодний.
 * Хто без їжі — одразу отримує Голодний, щоб це не загубилося до кінця доби.
 */
export function eatTogether(campaignId: string): string[] {
  const c = useCampaigns.getState().campaigns[campaignId];
  const ms = useMice.getState();
  const lines: string[] = [];
  for (const m of partyMice(c, ms.mice)) {
    const meal = eatMeal(m);
    if (meal.foodId) {
      ms.mutate(m.id, () => meal.mouse);
      const what = itemText(meal.foodId).name.toLowerCase();
      lines.push(`${m.name}: ${what} — ${meal.left ? `лишилось ${usesLeft(meal.left)}` : 'з’їдено останнє'}`);
    } else {
      ms.mutate(m.id, (x) => addCondition(x, 'condition.hungry', crypto.randomUUID()));
      lines.push(`${m.name}: їжі немає — стан Голодний`);
    }
  }
  const text = lines.length ? lines.join('; ') : 'немає мишенят на цьому пристрої';
  useCampaigns.getState().mutate(campaignId, (x) => log({ ...x, clock: { ...x.clock, ateToday: true } }, `Група поїла: ${text}.`, 'camp'));
  return lines;
}

/** Доба без їжі чи відпочинку — стан кожному мишеняті групи, у кого його ще немає. Повертає імена. */
export function giveCondition(c: Campaign, defId: string): string[] {
  const ms = useMice.getState();
  const names: string[] = [];
  for (const m of partyMice(c, ms.mice)) {
    if (hasCondition(m, defId)) continue;
    ms.mutate(m.id, (x) => addCondition(x, defId, crypto.randomUUID()));
    names.push(m.name);
  }
  return names;
}

/** Їжа знімає Голодний, тривалий відпочинок — Виснажений (с. 11). */
export function clearCondition(c: Campaign, defId: string): void {
  const ms = useMice.getState();
  for (const m of partyMice(c, ms.mice)) if (hasCondition(m, defId)) ms.mutate(m.id, (x) => removeCondition(x, defId));
}
