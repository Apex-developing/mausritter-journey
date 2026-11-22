import { useEffect } from 'react';
import { partyWiped } from '../../core/campaign';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { buryFallen } from './deaths';
import { PartyFallen, QuestComplete } from './Finale';
import { CampaignMap } from './CampaignMap';
import { SiteView } from './SiteView';

/**
 * Мапа або локація активної кампанії. Вибір тут, а не всередині мапи:
 * сцена PixiJS прив'язана до свого контейнера і має створюватися заново.
 */
export function CampaignScreen({ onNoCampaign }: { onNoCampaign: () => void }) {
  const campaign = useCampaigns((st) => (st.activeId ? st.campaigns[st.activeId] : undefined));
  const mice = useMice((st) => st.mice);
  // СИЛ до нуля могли виставити й вручну на листі — загиблих перевіряємо при кожній зміні.
  useEffect(() => {
    if (campaign) buryFallen(campaign.id);
  }, [campaign?.id, mice]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!campaign) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
        <div>
          <p>Ще немає пригоди.</p>
          <button className="link-button" onClick={onNoCampaign}>
            Створити пригоду
          </button>
        </div>
      </div>
    );
  }
  if (partyWiped(campaign)) return <PartyFallen campaign={campaign} />;
  if (campaign.ended) return <QuestComplete campaign={campaign} />;
  return campaign.currentSite ? <SiteView campaign={campaign} /> : <CampaignMap key={campaign.id} campaign={campaign} />;
}
