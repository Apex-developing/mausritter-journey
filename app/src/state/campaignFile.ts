import { CAMPAIGN_SCHEMA, migrateCampaign, type Campaign } from '../core/campaign';
import type { Mouse } from '../core/model';
import { MOUSE_SCHEMA, migrateMouse } from './migrations';

/**
 * Пригода у файлі (SPEC 7: резервна копія; 2.4: перенесення між пристроями).
 * Разом із кампанією — мишенята гравців і їхні найманці, бо кампанія посилається на них за id.
 */
export const CAMPAIGN_FORMAT = 'mausritter-journey/campaign';

export interface CampaignFile {
  format: typeof CAMPAIGN_FORMAT;
  campaignSchema: number;
  mouseSchema: number;
  exportedAt: string;
  campaign: Campaign;
  mice: Mouse[];
}

export function toCampaignFile(campaign: Campaign, allMice: Record<string, Mouse>): CampaignFile {
  const players = campaign.playerIds.map((id) => allMice[id]).filter((m): m is Mouse => !!m);
  const hirelings = Object.values(allMice).filter((m) => m.employerId && campaign.playerIds.includes(m.employerId));
  return {
    format: CAMPAIGN_FORMAT,
    campaignSchema: CAMPAIGN_SCHEMA,
    mouseSchema: MOUSE_SCHEMA,
    exportedAt: new Date().toISOString(),
    campaign,
    mice: [...players, ...hirelings],
  };
}

/**
 * Прочитати файл пригоди. Якщо така пригода чи мишенята вже є на цьому пристрої —
 * імпортуємо як копію з новими id, щоб нічого локального не перезаписати.
 */
export function parseCampaignFile(
  text: string,
  existing: { campaigns: Set<string>; mice: Set<string> },
): { campaign: Campaign; mice: Mouse[] } {
  let raw: Partial<CampaignFile>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Це не файл пригоди: не вдалося прочитати JSON.');
  }
  if (raw.format !== CAMPAIGN_FORMAT || !raw.campaign || typeof raw.campaignSchema !== 'number') {
    throw new Error('Це не файл пригоди Mausritter Journey.');
  }
  if (raw.campaignSchema > CAMPAIGN_SCHEMA) throw new Error('Пригоду збережено новішою версією застосунку — оновіть застосунок.');
  let campaign = migrateCampaign(raw.campaign, raw.campaignSchema);
  let mice = (raw.mice ?? []).map((m) => migrateMouse(m, raw.mouseSchema ?? MOUSE_SCHEMA));

  const suffix = Date.now().toString(36);
  const remap = new Map<string, string>();
  for (const m of mice) if (existing.mice.has(m.id)) remap.set(m.id, `${m.id}-${suffix}`);
  const re = (id: string) => remap.get(id) ?? id;
  mice = mice.map((m) => ({ ...m, id: re(m.id), employerId: m.employerId ? re(m.employerId) : undefined }));

  const copy = existing.campaigns.has(campaign.id);
  campaign = {
    ...campaign,
    id: copy ? `${campaign.id}-${suffix}` : campaign.id,
    name: copy ? `${campaign.name} (копія)` : campaign.name,
    playerIds: campaign.playerIds.map(re),
    turnOrder: campaign.turnOrder.map(re),
    combat: null,
  };
  return { campaign, mice };
}
