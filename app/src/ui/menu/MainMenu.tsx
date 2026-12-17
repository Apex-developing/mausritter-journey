import { partyWiped, type Campaign } from '../../core/campaign';
import { settlementName } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { Avatar } from '../Avatar';
import { WATCH_NAMES } from '../campaign/clockText';
import { useState } from 'react';
import { ExternalLink } from '../ExternalLink';
import { DONATE_URL, MAUSRITTER_COPYRIGHT } from './legal';
import { LegalSheet } from './LegalSheet';
import { ItchNotice } from '../promo/ItchNotice';
import { PromoBanner } from '../promo/PromoBanner';
import { SupportLink } from '../promo/SupportLink';
import { lastCampaign } from './lastCampaign';
import s from './MainMenu.module.css';

export type MenuTarget = 'continue' | 'new' | 'adventures' | 'library' | 'settings' | 'guide';

/** Де зараз група: назва поселення або номер гекса. */
function whereText(c: Campaign): string {
  const hex = c.world.hexes[c.partyHex - 1];
  if (c.currentSite) return `у локації, гекс ${c.partyHex}`;
  return hex?.settlement !== undefined ? settlementName(c.world.settlements[hex.settlement]) : `гекс ${c.partyHex}`;
}

/** Головне меню: застосунок відкривається грою, а не бібліотекою інструментів. */
export function MainMenu({ onGo }: { onGo: (t: MenuTarget) => void }) {
  const campaigns = useCampaigns((st) => st.campaigns);
  const activeId = useCampaigns((st) => st.activeId);
  const mice = useMice((st) => st.mice);
  const last = lastCampaign(campaigns, activeId);
  const count = Object.keys(campaigns).length;
  const party = last ? last.playerIds.map((id) => mice[id]).filter((m) => !!m) : [];
  const [legal, setLegal] = useState(false);

  return (
    <div className={s.page}>
      <div className={s.hero}>
        <h1 className={s.title}>Mausritter Journey</h1>
        <p className={s.tagline}>Мишачі мандри: листи, мапа й оракул в одній кишені</p>
      </div>

      {last && (
        <button className={s.continue} onClick={() => onGo('continue')}>
          <span className={s.kicker}>Продовжити</span>
          <span className={s.name}>{last.name}</span>
          <span className={s.sub}>
            День {last.clock.day} · {WATCH_NAMES[last.clock.watch]} · {whereText(last)}
          </span>
          {partyWiped(last) ? (
            <span className={s.sub}>Група загинула — світ чекає на нових мандрівників</span>
          ) : last.ended ? (
            <span className={s.sub}>Квест виконано на {last.ended.day}-й день — можна мандрувати далі</span>
          ) : (
            <span className={s.party}>
              {party.map((m) => (
                <span key={m.id} className={s.member}>
                  <Avatar mouse={m} size={28} />
                  <span>
                    {m.name}
                    <span className={s.hp}>
                      {' '}
                      ПЗ {m.hp.current}/{m.hp.max}
                    </span>
                  </span>
                </span>
              ))}
              {last.external.length > 0 && <span className={s.sub}>+ {last.external.length} з інших пристроїв</span>}
            </span>
          )}
        </button>
      )}

      <ItchNotice />

      <nav className={s.items}>
        <button className={`${s.item} ${!last ? s.primary : ''}`} onClick={() => onGo('new')}>
          Нова пригода
          <span className={s.itemSub}>Світ, квест і група — за кілька кроків</span>
        </button>
        <button className={s.item} onClick={() => onGo('adventures')}>
          Мої пригоди
          <span className={s.itemSub}>{count ? `На пристрої: ${count} · у файл і з файлу` : 'Відкрити пригоду з файлу'}</span>
        </button>
        <button className={s.item} onClick={() => onGo('library')}>
          Мишенята
          <span className={s.itemSub}>Листи персонажів і найманці</span>
        </button>
        <button className={s.item} onClick={() => onGo('guide')}>
          Як грати соло
          <span className={s.itemSub}>Коло гри, оракул, подорож і табір — на одному екрані</span>
        </button>
        <button className={s.item} onClick={() => onGo('settings')}>
          Налаштування
          <span className={s.itemSub}>Кубики, вигляд, резервна копія</span>
        </button>
      </nav>

      <footer className={s.footer}>
        <ExternalLink href={DONATE_URL} className={s.support}>
          <svg className={s.heart} viewBox="0 0 24 24" aria-hidden>
            <defs>
              <clipPath id="mr-heart">
                <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 4.5 6.4 4.1c2.2-.2 4 1 5.6 3 1.6-2 3.4-3.2 5.6-3 3.7.4 5.5 4.3 4 7.7C19.5 16.4 12 21 12 21z" />
              </clipPath>
            </defs>
            <g clipPath="url(#mr-heart)">
              <rect width="24" height="12" fill="#0057b7" />
              <rect y="12" width="24" height="12" fill="#ffd700" />
            </g>
          </svg>
          <span>
            <span className={s.supportTitle}>Підтримаймо наших захисників</span>
            <span className={s.supportSub}>Донат фонду «Повернись живим» ↗</span>
          </span>
        </ExternalLink>

        <PromoBanner />

        <div className={s.links}>
          <SupportLink className={s.legalLink} />
          <button className={s.legalLink} onClick={() => setLegal(true)}>
            Ліцензія Mausritter і права
          </button>
        </div>
        <p className={s.credits} lang="en">
          {MAUSRITTER_COPYRIGHT}
          <br />
          Made by Sergii Trynchuk / Apex-Developing 2026
        </p>
      </footer>
      <LegalSheet open={legal} onClose={() => setLegal(false)} />
    </div>
  );
}
