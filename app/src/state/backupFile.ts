import { CAMPAIGN_SCHEMA, migrateCampaign, type Campaign } from '../core/campaign';
import type { Mouse } from '../core/model';
import { CAMPAIGN_FORMAT, parseCampaignFile } from './campaignFile';
import { MOUSE_SCHEMA, migrateMouse } from './migrations';

/**
 * Резервна копія всього пристрою (SPEC 7): усі пригоди й усі мишенята одним файлом.
 * Відновлення нічого не перезаписує — що вже є на пристрої (за id), лишається як було.
 */
export const BACKUP_FORMAT = 'mausritter-journey/backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  campaignSchema: number;
  mouseSchema: number;
  exportedAt: string;
  campaigns: Campaign[];
  mice: Mouse[];
}

export function toBackup(campaigns: Record<string, Campaign>, mice: Record<string, Mouse>): BackupFile {
  return {
    format: BACKUP_FORMAT,
    campaignSchema: CAMPAIGN_SCHEMA,
    mouseSchema: MOUSE_SCHEMA,
    exportedAt: new Date().toISOString(),
    campaigns: Object.values(campaigns),
    mice: Object.values(mice),
  };
}

export interface Restored {
  campaigns: Campaign[];
  mice: Mouse[];
  /** Скільки записів пропущено, бо вони вже є на пристрої. */
  skipped: number;
}

/** Прочитати резервну копію або файл однієї пригоди — обидва формати відкриваються з налаштувань. */
export function parseBackup(text: string, existing: { campaigns: Set<string>; mice: Set<string> }): Restored {
  let raw: Partial<Omit<BackupFile, 'format'>> & { format?: string };
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Не вдалося прочитати файл: це не JSON.');
  }
  if (raw.format === CAMPAIGN_FORMAT) {
    const one = parseCampaignFile(text, existing);
    return { campaigns: [one.campaign], mice: one.mice, skipped: 0 };
  }
  if (raw.format !== BACKUP_FORMAT || !Array.isArray(raw.campaigns) || !Array.isArray(raw.mice)) {
    throw new Error('Це не резервна копія Mausritter Journey.');
  }
  const cs = raw.campaignSchema ?? CAMPAIGN_SCHEMA;
  const ms = raw.mouseSchema ?? MOUSE_SCHEMA;
  if (cs > CAMPAIGN_SCHEMA || ms > MOUSE_SCHEMA) throw new Error('Копію збережено новішою версією застосунку — оновіть застосунок.');

  const campaigns = raw.campaigns.filter((c) => !existing.campaigns.has(c.id)).map((c) => migrateCampaign(c, cs));
  const mice = raw.mice.filter((m) => !existing.mice.has(m.id)).map((m) => migrateMouse(m, ms));
  const skipped = raw.campaigns.length - campaigns.length + raw.mice.length - mice.length;
  return { campaigns, mice, skipped };
}
