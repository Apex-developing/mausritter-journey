import { useRef, useState } from 'react';
import { completeQuest, enterSite, patchHex, rerollHex, type Campaign } from '../../core/campaign';
import { distance } from '../../core/hex';
import { createRng, randomSeed } from '../../core/rng';
import type { Encounter } from '../../core/sitegen';
import { kinText } from '../../data/text';
import { FACTION_TEXT, ZONE_TEXT } from '../../data/uk/world';
import { questText, rumourText, settlementLines, settlementName, siteLines, tavernName, wt } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import type { CardOpen, CardSection } from './cardSection';
import { HexPlaces } from './HexPlaces';
import { siteVisited } from './nextStep';
import { RecruitPicker } from './Recruits';
import { ServicesBar } from './Services';
import s from './CampaignMap.module.css';

/**
 * Картка гекса (SPEC 6.5) розділами: «Тут» — що бачить група й що можна дослідити,
 * «Послуги» — корчма, крамниця, найм, «Записи» — нотатки й знахідки.
 * Головна дія (йти, увійти) закріплена внизу, щоб не губилася під текстом.
 */
export function HexCard({
  campaign,
  n,
  open,
  onClose,
  onGo,
  onEncounter,
  onEvents,
  onToast,
}: {
  campaign: Campaign;
  n: number | null;
  open: CardOpen;
  onClose: () => void;
  onGo: (n: number) => void;
  onEncounter: (e: Encounter, source: string, level?: number) => void;
  onEvents: (texts: string[], encounters?: Encounter[]) => void;
  onToast: (t: string) => void;
}) {
  const mutate = useCampaigns((st) => st.mutate);
  const [section, setSection] = useState<CardSection>(open.section ?? 'here');
  // Висота не зменшується при перемиканні вкладок — інакше вкладки «стрибають» з-під пальця.
  const cardRef = useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = useState(0);
  const pick = (next: CardSection) => {
    setMinHeight((h) => Math.max(h, cardRef.current?.offsetHeight ?? 0));
    setSection(next);
  };
  const w = campaign.world;
  const id = campaign.id;
  const gm = campaign.gmView;

  const hex = n !== null ? w.hexes[n - 1] : null;
  const hs = n !== null ? campaign.hexes[n] : null;
  const visible = !!hs && (hs.state === 'revealed' || gm);
  const partyHere = !!hex && campaign.partyHex === hex.n;
  const settlement = hex?.settlement !== undefined ? w.settlements[hex.settlement] : null;
  const site = hex?.site ? w.sites.find((x) => x.id === hex.site) : null;
  const heardHere = n !== null ? w.rumours.filter((r) => r.hexN === n && campaign.rumoursHeard.includes(r.n)) : [];
  const adjacent = hex ? distance(w.hexes[campaign.partyHex - 1], hex) === 1 : false;
  const found = hs?.found ?? [];

  const sections: { key: CardSection; label: string }[] = [
    { key: 'here', label: 'Тут' },
    ...(visible && settlement && (partyHere || gm) ? [{ key: 'services' as const, label: 'Послуги' }] : []),
    { key: 'notes', label: found.length ? `Записи (${found.length})` : 'Записи' },
  ];
  const current = sections.some((x) => x.key === section) ? section : 'here';

  const title = hex ? `${hex.n}. ${visible ? hs?.landmarkText || wt(hex.landmarkId) : hs?.state === 'known' ? 'Відомий гекс' : 'Невідомо'}` : '';

  // Закріплені дії: рух, вхід до локації, перекидання, видимість для гравців.
  const canGo = (adjacent || gm) && !partyHere;
  const canEnter = visible && !!site && (partyHere || gm);
  const canReroll = campaign.mode === 'oracle' && visible && !!hex && (hex.role === 'filler' || hex.role === 'safe');
  const pinned = canGo || canEnter || canReroll || gm;
  // Звітувати можна вдома, коли група вже побувала в головній локації; Майстер вирішує сам.
  const mainSite = w.sites.find((x) => x.main);
  const canReport = !!settlement?.questGiver && partyHere && !campaign.ended && (gm || (!!mainSite && siteVisited(campaign, mainSite.id)));
  const [reporting, setReporting] = useState(false);
  const questBlock = (
    <div className={s.quest}>
      <p>
        <strong>Квест:</strong> {campaign.questText || questText(w)}
      </p>
      {canReport &&
        (reporting ? (
          <div className={s.row}>
            <Button onClick={() => mutate(id, completeQuest)}>Так, квест виконано</Button>
            <Button variant="ghost" onClick={() => setReporting(false)}>
              Ще ні
            </Button>
          </div>
        ) : (
          <Button onClick={() => setReporting(true)}>Звітувати замовнику</Button>
        ))}
    </div>
  );

  return (
    <Sheet open={!!hex} title={title} onClose={onClose}>
      {hex && hs && (
        <div className={s.card} ref={cardRef} style={{ minHeight }}>
          <p className={s.muted}>
            {ZONE_TEXT[hex.zone]} · {visible ? wt(hex.type) : 'ще не досліджено'}
            {visible && hex.difficult ? ' · складна місцевість (2 варти)' : ''}
            {partyHere ? ' · група тут' : ''}
          </p>

          {sections.length > 1 && (
            <div className={s.tabs} role="tablist">
              {sections.map((x) => (
                <button key={x.key} role="tab" aria-selected={current === x.key} className={current === x.key ? s.tabOn : s.tab} onClick={() => pick(x.key)}>
                  {x.label}
                </button>
              ))}
            </div>
          )}

          {current === 'here' && (
            <>
              {/* У поселенні деталь гекса — саме слово «Поселення»; опис нижче скаже більше. */}
              {visible && (!settlement || hs.detailText) && <p>{hs.detailText || wt(hex.detailId)}</p>}
              {/* Спершу те, що група може зробити тут, потім опис місця. */}
              {visible && !gm && partyHere && <HexPlaces campaign={campaign} hexN={hex.n} onEncounter={onEncounter} onEvents={onEvents} />}

              {!visible && heardHere.map((r) => <p key={r.n}>Чутка: {rumourText(w, r)}</p>)}
              {!visible && !heardHere.length && (
                <p className={s.muted}>{hs.state === 'known' ? 'Про це місце вже чули, але ще не бачили на власні очі.' : 'Туман. Щоб дізнатися, що тут, треба прийти.'}</p>
              )}

              {visible && settlement && (
                <div className={s.block}>
                  {/* Повернулися з головної локації — звіт замовнику найперше, над описом поселення. */}
                  {canReport && questBlock}
                  <h3>
                    {kinText(settlement.kinId).settlement} «{settlementName(settlement)}» · {wt(`settle.size.${settlement.size}`)}
                  </h3>
                  {settlementLines(settlement).map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                  {tavernName(settlement) && (
                    <p>
                      Корчма {tavernName(settlement)} — {wt(settlement.tavern!.dishId).toLowerCase()}.
                    </p>
                  )}
                  {settlement.questGiver && !canReport && questBlock}
                  {settlement.services.length > 0 && (
                    <div className={s.chips}>
                      {settlement.services.map((sv) => (
                        <span key={sv} className={s.chip}>
                          {wt(sv)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {visible && site && (
                <div className={s.block}>
                  <h3>{wt(site.structureId)}</h3>
                  <p>{siteLines(site).told}</p>
                  {gm && (
                    <p className={s.gmText}>
                      {siteLines(site).secret} Фракції: {site.factions.map((f) => FACTION_TEXT[f]?.name).join(' проти ')}.
                    </p>
                  )}
                </div>
              )}

            </>
          )}

          {current === 'services' && settlement && (
            <>
              <ServicesBar campaign={campaign} settlement={settlement} initial={open.service} />
              {partyHere && (
                <details className={s.block}>
                  <summary>Нове мишеня в групі{campaign.fallen?.length ? ' (замість загиблих)' : ''}</summary>
                  <RecruitPicker campaign={campaign} onDone={onClose} />
                </details>
              )}
            </>
          )}

          {current === 'notes' && (
            <>
              {visible && found.length > 0 && (
                <div className={s.found}>
                  <strong>Знайдено тут</strong>
                  <ul>
                    {found.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              <label className={s.field}>
                Нотатки гравців
                <textarea
                  defaultValue={hs.notes}
                  key={`n${hex.n}`}
                  onBlur={(e) => e.target.value !== hs.notes && mutate(id, (c) => patchHex(c, hex.n, { notes: e.target.value }))}
                />
              </label>
              {gm && (
                <div className={s.gmEdit}>
                  <label className={s.field}>
                    Орієнтир (правка Майстра)
                    <input
                      defaultValue={hs.landmarkText ?? ''}
                      placeholder={wt(hex.landmarkId)}
                      key={`l${hex.n}`}
                      onBlur={(e) => mutate(id, (c) => patchHex(c, hex.n, { landmarkText: e.target.value || undefined }))}
                    />
                  </label>
                  <label className={s.field}>
                    Деталь (правка Майстра)
                    <textarea
                      defaultValue={hs.detailText ?? ''}
                      placeholder={wt(hex.detailId)}
                      key={`d${hex.n}`}
                      onBlur={(e) => mutate(id, (c) => patchHex(c, hex.n, { detailText: e.target.value || undefined }))}
                    />
                  </label>
                  <label className={s.field}>
                    Таємні нотатки Майстра
                    <textarea
                      defaultValue={hs.gmNotes}
                      key={`g${hex.n}`}
                      onBlur={(e) => e.target.value !== hs.gmNotes && mutate(id, (c) => patchHex(c, hex.n, { gmNotes: e.target.value }))}
                    />
                  </label>
                </div>
              )}
            </>
          )}

          {pinned && (
            <div className={s.pinned}>
              {canGo && (
                <Button
                  onClick={() => {
                    onGo(hex.n);
                    onClose();
                  }}
                >
                  {gm ? 'Поставити групу сюди' : hex.difficult ? 'Йти сюди (2 варти)' : 'Йти сюди'}
                </Button>
              )}
              {canEnter &&
                site.entrances.map((e, i) => (
                  <Button
                    key={e}
                    variant={i === 0 ? 'danger' : 'ghost'}
                    onClick={() => {
                      mutate(id, (c) => enterSite(c, site.id, e));
                      onClose();
                    }}
                  >
                    {i === 0 ? 'Увійти до локації' : 'Другий вхід'}
                  </Button>
                ))}
              {canReroll && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    mutate(id, (c) => rerollHex(c, hex.n, createRng(randomSeed())));
                    onToast('Гекс перекинуто');
                  }}
                >
                  Перекинути
                </Button>
              )}
              {gm && (
                <Button variant="ghost" onClick={() => mutate(id, (c) => patchHex(c, hex.n, { state: hs.state === 'revealed' ? 'hidden' : 'revealed' }))}>
                  {hs.state === 'revealed' ? 'Сховати від гравців' : 'Відкрити гравцям'}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
