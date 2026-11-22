import type { Campaign } from '../../core/campaign';

/** Остання пригода: активна, а якщо її немає — та, у яку грали найпізніше. */
export function lastCampaign(campaigns: Record<string, Campaign>, activeId: string | null): Campaign | undefined {
  if (activeId && campaigns[activeId]) return campaigns[activeId];
  return Object.values(campaigns).sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt))[0];
}
