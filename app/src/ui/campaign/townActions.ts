import { log } from '../../core/campaign';
import { advanceWatch, type ClockEvent } from '../../core/clock';
import { canLevelUp } from '../../core/advance';
import { setStat } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import { itemName } from '../../data/text';
import { useCampaigns } from '../../state/campaigns';
import { hirelingsOf, useMice } from '../../state/mice';
import { applyEvents } from './clockText';
import { localPlayers } from './grants';
import { clearCondition } from './partyNeeds';

/** Ціни «Їжа та нічліг» (с. 44): нари 1 з, окрема кімната 5 з, звичайна страва 2 з — з кожного мишеняти. */
export const INN_PRICE = { bunk: 1, room: 5, meal: 2 } as const;

/**
 * Ночівля в корчмі: платить обраний (за всю групу), ніч до ранку — тривалий відпочинок
 * без зустрічей, усі ПЗ у мишенят і найманців (с. 11, 44).
 */
export function innNight(campaignId: string, payerId: string, kind: 'bunk' | 'room'): string[] {
  const camp = useCampaigns.getState();
  const ms = useMice.getState();
  const c = camp.campaigns[campaignId];
  const party = localPlayers(c, ms.mice).flatMap((m) => [m, ...hirelingsOf(ms.mice, m.id)]);
  const cost = INN_PRICE[kind] * party.length;
  const payer = ms.mice[payerId];
  if (!payer || payer.pips < cost) return [`Не вистачає зерняток: ночівля коштує ${cost} з.`];
  ms.mutate(payerId, (m) => ({ ...m, pips: m.pips - cost }));
  for (const m of party) ms.mutate(m.id, (x) => setStat(x, 'hp', 'current', x.hp.max));
  clearCondition(c, 'condition.exhausted');
  const rng = createRng(randomSeed());
  let texts: string[] = [];
  camp.mutate(campaignId, (x) => {
    let clock = x.clock;
    const events: ClockEvent[] = [];
    // Спимо до ранку: щонайменше одна варта, далі — поки не настане ранкова.
    do {
      const r = advanceWatch(rng, clock, { wilderness: false, resting: true });
      clock = r.clock;
      events.push(...r.events);
    } while (clock.watch !== 0);
    const r = applyEvents({ ...x, clock }, events, rng);
    texts = r.texts;
    const room = kind === 'bunk' ? 'на нарах' : 'в окремій кімнаті';
    return log(r.campaign, `Ночівля в корчмі ${room}: ${payer.name} платить ${cost} з; усі ПЗ відновлено.`, 'town');
  });
  return [`Ніч ${kind === 'bunk' ? 'на нарах' : 'в окремій кімнаті'} (${cost} з): усі ПЗ відновлено, настав ранок.`, ...texts];
}

export function innMeal(campaignId: string, payerId: string): string[] {
  const camp = useCampaigns.getState();
  const ms = useMice.getState();
  const c = camp.campaigns[campaignId];
  const party = localPlayers(c, ms.mice).flatMap((m) => [m, ...hirelingsOf(ms.mice, m.id)]);
  const cost = INN_PRICE.meal * party.length;
  const payer = ms.mice[payerId];
  if (!payer || payer.pips < cost) return [`Не вистачає зерняток: страва для всіх — ${cost} з.`];
  ms.mutate(payerId, (m) => ({ ...m, pips: m.pips - cost }));
  clearCondition(c, 'condition.hungry');
  camp.mutate(campaignId, (x) => log({ ...x, clock: { ...x.clock, ateToday: true } }, `Страва в корчмі для всіх: ${cost} з.`, 'town'));
  return [`Група поїла (${cost} з). Голод сьогодні не загрожує.`];
}

/**
 * Здобич → ПД (с. 11): за кожне зернятко вартості скарбу, принесеного в безпечне місце, — 1 ПД,
 * порівну між мишенятами гравців. Рахуємо знайдені зернятка й цінність ще не врахованих скарбів.
 */
export function turnInLoot(campaignId: string): string[] {
  const camp = useCampaigns.getState();
  const ms = useMice.getState();
  const c = camp.campaigns[campaignId];
  const players = localPlayers(c, ms.mice);
  if (!players.length) return ['Немає мишенят на цьому пристрої.'];
  const items = players.flatMap((m) => m.items.filter((i) => (i.value ?? 0) > 0 && !i.credited).map((i) => ({ owner: m.id, i })));
  const total = (c.pendingXp ?? 0) + items.reduce((a, x) => a + (x.i.value ?? 0), 0);
  if (!total) return ['Немає нової здобичі: принесіть скарби чи зернятка з небезпечних місць.'];
  const share = Math.floor(total / players.length);
  for (const m of players) {
    ms.mutate(m.id, (x) => ({
      ...x,
      xp: x.xp + share,
      items: x.items.map((i) => (items.some((y) => y.i.uid === i.uid) ? { ...i, credited: true } : i)),
    }));
  }
  camp.mutate(campaignId, (x) => log({ ...x, pendingXp: 0 }, `Здобич у безпечному місці: ${total} з вартості → по ${share} ПД кожному.`, 'find'));
  const lines = [
    `Здобич: ${total} з (${items.map((x) => itemName(x.i)).join(', ') || 'зернятка'}) → по ${share} ПД.`,
  ];
  for (const m of players) {
    const after = useMice.getState().mice[m.id];
    if (after && canLevelUp(after)) lines.push(`${after.name} може піднятися на новий рівень — кнопка «Новий рівень!» на листі.`);
  }
  return lines;
}

/** Продати скарб за його цінність; якщо ПД за нього ще не враховано — зернятка йдуть у здобич. */
export function sellTreasure(campaignId: string, ownerId: string, uid: string): string {
  const ms = useMice.getState();
  const it = ms.mice[ownerId]?.items.find((i) => i.uid === uid);
  if (!it || !it.value) return '';
  ms.mutate(ownerId, (m) => ({ ...m, pips: m.pips + it.value!, items: m.items.filter((i) => i.uid !== uid) }));
  if (!it.credited) useCampaigns.getState().mutate(campaignId, (x) => ({ ...x, pendingXp: (x.pendingXp ?? 0) + it.value! }));
  useCampaigns.getState().mutate(campaignId, (x) => log(x, `Продано: ${itemName(it)} за ${it.value} з.`, 'town'));
  return `${itemName(it)} — продано за ${it.value} з.`;
}
