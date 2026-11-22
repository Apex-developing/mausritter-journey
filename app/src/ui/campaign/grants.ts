import { generateHireling } from '../../core/character';
import { hearRumour, log, type Campaign } from '../../core/campaign';
import type { Grant } from '../../core/encounter';
import { distance } from '../../core/hex';
import { addItem, setStat } from '../../core/mouseOps';
import type { Mouse } from '../../core/model';
import { roll } from '../../core/dice';
import { createRng, randomSeed } from '../../core/rng';
import { hirelingName, itemText } from '../../data/text';
import { wt, rumourText } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';

/** Мишенята гравців на цьому пристрої (лише в них є лист, куди класти отримане). */
export function localPlayers(c: Campaign, mice: Record<string, Mouse>): Mouse[] {
  return c.playerIds.map((id) => mice[id]).filter((m): m is Mouse => !!m);
}

/** Назва знахідки: «Магічний меч: Вовчий зуб», «Золотий перстень (500 з)». */
function grantName(g: Extract<Grant, { kind: 'item' }>): string {
  if (!g.nameId) return itemText(g.defId).name;
  const text = wt(g.nameId);
  if (g.nameId.startsWith('sword.')) return `Магічна зброя «${text.split(':')[0]}»`;
  return text.replace(/\s*\(.*\)$/, '');
}

/**
 * Видати отримане мишеняті `receiverId`: предмети — в інвентар (не влізло — перевантаження),
 * зернятка — в гаманець і в «здобич для ПД», найманець — до наймача.
 * Повертає рядки для журналу й підказки.
 */
export function applyGrants(campaignId: string, receiverId: string, grants: Grant[], source: string): string[] {
  const mice = useMice.getState();
  const camp = useCampaigns.getState();
  const rng = createRng(randomSeed());
  const lines: string[] = [];
  const receiver = mice.mice[receiverId];
  for (const g of grants) {
    if (g.kind === 'item') {
      const name = grantName(g);
      mice.mutate(receiverId, (m) => {
        const uid = crypto.randomUUID();
        const next = addItem(m, g.defId, uid);
        return {
          ...next,
          items: next.items.map((i) =>
            i.uid === uid
              ? { ...i, usageMarked: g.usageMarked ?? 0, ...(g.nameId ? { customName: name } : {}), ...(g.value ? { value: g.value } : {}) }
              : i,
          ),
        };
      });
      const left = 3 - (g.usageMarked ?? 0);
      const word = left === 1 ? 'витрата' : 'витрати';
      const extra = g.usageMarked ? ` (лишилось ${left} ${word})` : g.value ? ` — ${g.value} з` : '';
      lines.push(`${receiver?.name ?? ''} отримує: ${name}${extra}`);
    } else if (g.kind === 'pips') {
      mice.mutate(receiverId, (m) => ({ ...m, pips: m.pips + g.amount }));
      camp.mutate(campaignId, (c) => ({ ...c, pendingXp: (c.pendingXp ?? 0) + g.amount }));
      lines.push(`${receiver?.name ?? ''} отримує ${g.amount} зерняток (ПД — коли повернетесь у поселення)`);
    } else if (g.kind === 'hireling') {
      const h = { ...generateHireling(rng, g.type, receiverId), wagePerDay: 0 };
      mice.addMouse(h);
      lines.push(`До групи приєднується ${h.name} (${hirelingName(g.type)}), без платні`);
    } else if (g.kind === 'heal') {
      const c = camp.campaigns[campaignId];
      for (const m of localPlayers(c, mice.mice)) mice.mutate(m.id, (x) => setStat(x, 'hp', 'current', x.hp.max));
      lines.push('Рани загоюються: усі ПЗ відновлено');
    } else if (g.kind === 'rumour') {
      const n = roll(rng, 6);
      camp.mutate(campaignId, (c) => hearRumour(c, n));
      const c = useCampaigns.getState().campaigns[campaignId];
      const r = c.world.rumours.find((x) => x.n === n);
      if (r) lines.push(`Чутка: ${rumourText(c.world, r)}`);
    } else if (g.kind === 'reveal') {
      const c = camp.campaigns[campaignId];
      const here = c.world.hexes[c.partyHex - 1];
      const near = c.world.hexes.filter((h) => c.hexes[h.n].state === 'hidden' && distance(h, here) <= 2 && (h.site || h.settlement !== undefined || h.role === 'safe'));
      const pick = near.length ? rng.pick(near) : c.world.hexes.find((h) => c.hexes[h.n].state === 'hidden');
      if (pick) {
        camp.mutate(campaignId, (x) => ({ ...x, hexes: { ...x.hexes, [pick.n]: { ...x.hexes[pick.n], state: 'known' } } }));
        lines.push(`Підказують дорогу: гекс ${pick.n} — ${wt(pick.landmarkId)}`);
      }
    }
  }
  if (lines.length) camp.mutate(campaignId, (c) => log(c, `${source}: ${lines.join('; ')}.`, 'find'));
  return lines;
}
