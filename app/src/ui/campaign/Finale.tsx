import { useState, type ReactNode } from 'react';
import { playOn, type Campaign } from '../../core/campaign';
import { questText } from '../../data/worldText';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { Button } from '../Button';
import { MenuButton } from '../nav';
import { useNav } from '../navContext';
import { JournalSheet } from './Journal';
import { adventureStats, storyMoments } from './journalLog';
import { SupportLink } from '../promo/SupportLink';
import { RecruitPicker } from './Recruits';
import { plural, pluralWord } from './travel';
import s from './Finale.module.css';

/** Підсумок пригоди цифрами: скільки днів, гексів, локацій, чуток, боїв. */
function Stats({ campaign }: { campaign: Campaign }) {
  const st = adventureStats(campaign);
  const items: [number, string][] = [
    [st.days, pluralWord(st.days, 'день', 'дні', 'днів')],
    [st.hexes, pluralWord(st.hexes, 'гекс відкрито', 'гекси відкрито', 'гексів відкрито')],
    [st.sites, pluralWord(st.sites, 'локація', 'локації', 'локацій')],
    [st.rumours, pluralWord(st.rumours, 'чутка', 'чутки', 'чуток')],
    [st.fights, pluralWord(st.fights, 'бій', 'бої', 'боїв')],
  ];
  return (
    <dl className={s.stats}>
      {items.map(([n, label]) => (
        <div key={label} className={s.stat}>
          <dt>{label}</dt>
          <dd>{n}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Каркас фінального екрана: заголовок, підсумок, поворотні миті, дії. */
function Finale({
  campaign,
  kicker,
  title,
  lead,
  tone,
  children,
  after,
}: {
  campaign: Campaign;
  kicker: string;
  title: string;
  lead: ReactNode;
  tone: 'gold' | 'grey';
  children: ReactNode;
  after?: ReactNode;
}) {
  const [journal, setJournal] = useState(false);
  const moments = storyMoments(campaign);
  return (
    <div className={s.page}>
      <div className={s.top}>
        <MenuButton />
      </div>
      <header className={`${s.hero} ${tone === 'gold' ? s.gold : s.grey}`}>
        <span className={s.kicker}>{kicker}</span>
        <h2 className={s.title}>{title}</h2>
        <p className={s.campaign}>{campaign.name}</p>
      </header>
      <div className={s.lead}>{lead}</div>
      <Stats campaign={campaign} />

      {moments.length > 0 && (
        <section className={s.moments}>
          <h3>Як це було</h3>
          <ol>
            {moments.map((e, i) => (
              <li key={i}>
                {e.day !== undefined && <span className={s.when}>День {e.day}</span>}
                {e.text}
              </li>
            ))}
          </ol>
        </section>
      )}

      {(campaign.fallen?.length ?? 0) > 0 && (
        <section className={s.fallen}>
          <h3>Пам'ятаємо</h3>
          <ul>
            {campaign.fallen!.map((f) => (
              <li key={f.id}>
                {f.name} — день {f.day}, гекс {f.hexN}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={s.actions}>
        {children}
        <Button variant="ghost" onClick={() => setJournal(true)}>
          Прочитати журнал
        </Button>
      </div>
      {after}
      <JournalSheet campaign={campaign} open={journal} onClose={() => setJournal(false)} />
    </div>
  );
}

/** Квест виконано: свято, підсумок і вибір — грати далі в цьому світі чи до меню. */
export function QuestComplete({ campaign }: { campaign: Campaign }) {
  const mutate = useCampaigns((st) => st.mutate);
  const nav = useNav();
  const days = campaign.ended?.day ?? campaign.clock.day;
  return (
    <Finale
      campaign={campaign}
      tone="gold"
      kicker="Квест виконано"
      after={<SupportLink className={s.support}>Сподобалася пригода? Підтримати автора на itch ↗</SupportLink>}
      title="Мишенята повернулися з перемогою"
      lead={
        <>
          <p>
            <em>{campaign.questText || questText(campaign.world)}</em>
          </p>
          <p>
            Справу зроблено за {plural(days, 'день', 'дні', 'днів')}. Світ лишається таким, яким ви його зробили: відкриті гекси, знайомі
            поселення, борги й друзі — можна мандрувати далі тими самими мишенятами.
          </p>
        </>
      }
    >
      <Button
        onClick={() => {
          mutate(campaign.id, playOn);
          haptic('success');
        }}
      >
        Грати далі в цьому світі
      </Button>
      <Button variant="ghost" onClick={nav.menu}>
        До меню
      </Button>
    </Finale>
  );
}

/** Уся група загинула (с. 10): світ лишається, нова група може продовжити з дому. */
export function PartyFallen({ campaign }: { campaign: Campaign }) {
  const [picking, setPicking] = useState(false);
  return (
    <Finale
      campaign={campaign}
      tone="grey"
      kicker="Кінець цієї групи"
      title="Група загинула"
      lead={
        <p>
          Світ не скидається: усе відкрите на мапі, чутки й знахідки лишаються. Речі загиблих лежать там, де вони впали, — нова група може за
          ними повернутися.
        </p>
      }
    >
      {picking ? <RecruitPicker campaign={campaign} fresh onDone={() => setPicking(false)} /> : <Button onClick={() => setPicking(true)}>Зібрати нову групу</Button>}
    </Finale>
  );
}
