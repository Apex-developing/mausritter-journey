import { buryMouse, log } from '../../core/campaign';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';

/**
 * СИЛ до нуля — загибель (с. 10). Мишеня отримує позначку на листі й виходить із групи;
 * найманець — так само, і зникає зі смуги. Викликається після ходу ворогів і при зміні листів.
 */
export function buryFallen(campaignId: string): string[] {
  const c = useCampaigns.getState().campaigns[campaignId];
  if (!c) return [];
  const ms = useMice.getState();
  const names: string[] = [];
  const mark = (id: string) => ms.mutate(id, (m) => ({ ...m, fallen: { day: c.clock.day, hexN: c.partyHex, campaignId } }));
  for (const id of c.playerIds) {
    const m = ms.mice[id];
    if (!m || m.str.current > 0 || m.fallen) continue;
    mark(id);
    names.push(m.name);
    useCampaigns.getState().mutate(campaignId, (x) => buryMouse(x, m));
  }
  for (const h of Object.values(ms.mice)) {
    if (!h.employerId || h.fallen || h.str.current > 0 || !c.playerIds.includes(h.employerId)) continue;
    mark(h.id);
    names.push(h.name);
    useCampaigns.getState().mutate(campaignId, (x) => log({ ...x, turnOrder: x.turnOrder.filter((id) => id !== h.id) }, `Найманець ${h.name} загинув.`, 'fight'));
  }
  return names;
}
