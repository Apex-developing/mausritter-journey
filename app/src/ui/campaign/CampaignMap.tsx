import { useEffect, useRef, useState } from 'react';
import { hearRumour, moveParty, travelTime, type Campaign } from '../../core/campaign';
import { roll } from '../../core/dice';
import { distance } from '../../core/hex';
import { createRng, randomSeed } from '../../core/rng';
import { MapScene, type HexMarker, type SceneHex } from '../../map/MapScene';
import { haptic } from '../../platform';
import { assetUrl, firstAsset, hexFaceUrl } from '../../assets/manifest';
import { markerKeys } from '../../data/markers';
import { reducedMotion, useSettings } from '../../state/settings';
import { useCampaigns } from '../../state/campaigns';
import { rumourText } from '../../data/worldText';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { useToast } from '../Toast';
import { PartyStrip } from './PartyStrip';
import { MenuButton } from '../nav';
import { CombatPanel, CombatSetup } from './CombatPanel';
import { EncounterPanel, type EncounterState } from './EncounterPanel';
import { HexCard } from './HexCard';
import type { CardOpen } from './cardSection';
import type { Encounter } from '../../core/sitegen';
import { Tracker } from './Tracker';
import { applyEvents, sceneWatch, sceneWeather } from './clockText';
import s from './CampaignMap.module.css';

const MARKER: Record<string, HexMarker | undefined> = {
  home: 'home',
  settlement: 'settlement',
  mainSite: 'mainSite',
  sideSite: 'sideSite',
  safe: 'safe',
};

/** Гексомапа кампанії (SPEC 6.5). */
export function CampaignMap({ campaign }: { campaign: Campaign }) {
  const mutate = useCampaigns((st) => st.mutate);
  const undo = useCampaigns((st) => st.undo);
  const canUndo = useCampaigns((st) => (st.past[campaign.id]?.length ?? 0) > 0);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const campRef = useRef(campaign);
  campRef.current = campaign;
  const toast = useToast();

  const [card, setCard] = useState<{ n: number; open: CardOpen } | null>(null);
  const [gmConfirm, setGmConfirm] = useState(false);
  const [rumoursOpen, setRumoursOpen] = useState(false);

  const w = campaign.world;
  const id = campaign.id;

  // Сцена створюється раз на кампанію; далі лише синхронізуємо стани.
  useEffect(() => {
    if (!hostRef.current) return;
    const scene = new MapScene({
      onHexTap: (n) => onTap(n),
      onHexHold: (n) => {
        haptic('press');
        setCard({ n, open: {} });
      },
    });
    sceneRef.current = scene;
    let alive = true;
    const settings = useSettings.getState();
    void scene.init(hostRef.current, { reducedMotion: reducedMotion(settings) }).then(() => {
      if (!alive) return;
      const c = campRef.current;
      const back = assetUrl('hex.back');
      scene.setQuality(settings.quality);
      scene.setSeason(c.clock.season);
      scene.setHexes(
        c.world.hexes.map<SceneHex>((h) => ({
          ...h,
          state: c.hexes[h.n].state,
          marker: MARKER[h.role],
          faceUrl: hexFaceUrl(h.type, h.n, c.clock.season),
          backUrl: back,
          markerUrl: firstAsset(
            markerKeys(
              h,
              h.settlement !== undefined ? c.world.settlements[h.settlement] : undefined,
              h.site ? c.world.sites.find((x) => x.id === h.site) : undefined,
            ),
          ),
        })),
      );
      scene.movePartyTo(c.partyHex, false);
      scene.setGmView(c.gmView);
      scene.setWatch(sceneWatch(c), true);
      scene.setWeather(sceneWeather(c.clock.weatherId));
    });
    return () => {
      alive = false;
      scene.destroy();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, w.seed]);

  // Синхронізація стану кампанії → сцена (відкриття, рух, режим Майстра, «Скасувати»).
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    for (const h of w.hexes) scene.setHexState(h.n, campaign.hexes[h.n].state);
    scene.movePartyTo(campaign.partyHex);
    scene.setGmView(campaign.gmView);
  }, [campaign.hexes, campaign.partyHex, campaign.gmView, w.hexes]);

  // Освітлення й погода йдуть за трекером (SPEC 8.3).
  useEffect(() => {
    sceneRef.current?.setWatch(sceneWatch(campaign));
  }, [campaign.clock.watch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    sceneRef.current?.setWeather(sceneWeather(campaign.clock.weatherId));
  }, [campaign.clock.weatherId]);
  useEffect(() => {
    sceneRef.current?.setSeason(campaign.clock.season);
  }, [campaign.clock.season]);

  // Налаштування пристрою: рух і якість (SPEC 8.4).
  const motion = useSettings((st) => st.motion);
  const quality = useSettings((st) => st.quality);
  useEffect(() => {
    sceneRef.current?.setMotion(reducedMotion({ motion }));
  }, [motion]);
  useEffect(() => {
    sceneRef.current?.setQuality(quality);
  }, [quality]);

  function onTap(n: number) {
    const c = campRef.current;
    const here = c.world.hexes[c.partyHex - 1];
    const target = c.world.hexes[n - 1];
    // Дотик до сусіднього невідкритого гекса — група йде туди (оракул і гра з Майстром однаково).
    if (!c.gmView && c.hexes[n].state !== 'revealed' && distance(here, target) === 1) {
      go(n);
      return;
    }
    haptic('tap');
    setCard({ n, open: {} });
  }

  function go(n: number) {
    let result: ReturnType<typeof moveParty> | null = null;
    let texts: string[] = [];
    let encounters: Encounter[] = [];
    mutate(id, (c) => {
      result = moveParty(c, n);
      if (!('campaign' in result)) return null;
      // Перехід забирає варту (складна місцевість — дві); дорогою можлива зустріч (с. 21).
      if (c.gmView) return result.campaign;
      const rng = createRng(randomSeed());
      const t = travelTime(result.campaign, result.watches, rng);
      const ev = applyEvents(t.campaign, t.events, rng);
      texts = ev.texts;
      encounters = ev.encounters;
      return ev.campaign;
    });
    const r = result as ReturnType<typeof moveParty> | null;
    if (!r || 'error' in r) {
      toast.show('Можна йти лише в сусідній гекс');
      return;
    }
    haptic(r.revealed ? 'press' : 'tap');
    showEvents([...(r.watches > 1 ? ['Складна місцевість: дві варти'] : []), ...texts], encounters);
  }

  const [events, setEvents] = useState<string[]>([]);
  const [encounter, setEncounter] = useState<EncounterState | null>(null);
  const [fight, setFight] = useState<{ open: boolean; preset?: { creatureId: string; variant: number } }>({ open: false });
  function showEvents(texts: string[], encounters: Encounter[] = []) {
    // Справжня зустріч — одразу панель зустрічі з реакцією й діями; решта — текстом.
    if (encounters.length) {
      const e = encounters[0];
      setEncounter({ creatureId: e.creatureId, variant: e.variant, activityId: e.activityId, source: 'Зустріч у дикій місцевості' });
      const rest = texts.filter((t) => !t.startsWith('Зустріч'));
      if (rest.length) toast.show(rest[rest.length - 1]);
      return;
    }
    const important = texts.filter((t) => /Знамення|Погано|Виснажений|Голодний|витрату/.test(t));
    if (important.length) setEvents(important);
    else if (texts.length) toast.show(texts[texts.length - 1]);
  }

  return (
    <div className={`${s.shell} ${campaign.gmView ? s.gm : ''}`}>
      <PartyStrip campaign={campaign} />
    <div className={s.wrap}>
      <div className={s.top}>
        <MenuButton />
        <span className={s.name}>{campaign.name}</span>
        <span className={s.badge}>{campaign.mode === 'oracle' ? 'Оракул' : campaign.gmView ? 'Майстер бачить усе' : 'З Майстром'}</span>
        <div className={s.topActions}>
          <Button variant="ghost" disabled={!canUndo} onClick={() => undo(id)}>
            ↶
          </Button>
          <Button variant="ghost" onClick={() => setRumoursOpen(true)}>
            Чутки
          </Button>
          <Button variant="ghost" onClick={() => sceneRef.current?.fitView()} aria-label="Уся мапа">
            ⤢
          </Button>
          {campaign.mode === 'gm' &&
            (campaign.gmView ? (
              <Button variant="danger" onClick={() => mutate(id, (c) => ({ ...c, gmView: false }))}>
                Почати / сховати
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setGmConfirm(true)}>
                Майстер
              </Button>
            ))}
        </div>
      </div>

      <div ref={hostRef} className={s.canvasHost} />

      <Tracker
        campaign={campaign}
        onEvents={showEvents}
        onHere={(open = {}) => setCard({ n: campaign.partyHex, open })}
        onRumours={() => setRumoursOpen(true)}
        onGo={go}
      />

      {campaign.combat?.enemies && <CombatPanel campaign={campaign} onEnd={(l) => l.length && setEvents(['Бій завершено. Кидки на витрату:', ...l])} />}
      {toast.node}
      </div>

      <EncounterPanel
        key={encounter ? `${encounter.creatureId}-${encounter.source}-${encounter.level ?? 0}` : 'none'}
        campaign={campaign}
        encounter={encounter}
        onClose={() => setEncounter(null)}
        onFight={(e) => setFight({ open: true, preset: { creatureId: e.creatureId, variant: e.variant } })}
      />
      <CombatSetup key={fight.preset?.creatureId ?? 'free'} campaign={campaign} open={fight.open} preset={fight.preset} onClose={() => setFight({ open: false })} />

      <Sheet open={events.length > 0} title="Що сталося" onClose={() => setEvents([])}>
        <ul className={s.list}>
          {events.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
        <Button onClick={() => setEvents([])}>Зрозуміло</Button>
      </Sheet>

      {/* Підтвердження режиму Майстра (SPEC 11: попап) */}
      <Sheet open={gmConfirm} title="Увімкнути режим Майстра?" onClose={() => setGmConfirm(false)}>
        <p>Ви побачите всі гекси, кімнати й таємниці та зможете їх змінювати. Гравцям краще відвернутися.</p>
        <div className={s.row}>
          <Button
            variant="danger"
            onClick={() => {
              mutate(id, (c) => ({ ...c, gmView: true }));
              setGmConfirm(false);
              haptic('warning');
            }}
          >
            Так, я Майстер
          </Button>
          <Button variant="ghost" onClick={() => setGmConfirm(false)}>
            Скасувати
          </Button>
        </div>
      </Sheet>

      <Sheet open={rumoursOpen} title="Чутки" onClose={() => setRumoursOpen(false)}>
        <ol className={s.list}>
          {w.rumours
            .filter((r) => campaign.rumoursHeard.includes(r.n) || campaign.gmView)
            .map((r) => (
              <li key={r.n}>
                {rumourText(w, r)} <span className={s.muted}>гекс {r.hexN}{campaign.gmView ? ` · ${r.truth === 'true' ? 'правда' : r.truth === 'partial' ? 'частково' : 'брехня'}` : ''}</span>
              </li>
            ))}
        </ol>
        <Button
          onClick={() => {
            const n = roll(createRng(randomSeed()), 6);
            const fresh = !campaign.rumoursHeard.includes(n);
            mutate(id, (c) => hearRumour(c, n));
            toast.show(fresh ? `Нова чутка (к6 = ${n})` : `к6 = ${n}: цю чутку ви вже чули`);
          }}
        >
          Почути чутку (к6)
        </Button>
      </Sheet>

      <HexCard
        key={card ? `card-${card.n}-${card.open.section ?? ''}-${card.open.service ?? ''}` : 'card-none'}
        campaign={campaign}
        n={card?.n ?? null}
        open={card?.open ?? {}}
        onClose={() => setCard(null)}
        onGo={go}
        onEncounter={(e, source, level) => {
          setCard(null);
          setEncounter({ creatureId: e.creatureId, variant: e.variant, activityId: e.activityId, source, level });
        }}
        onEvents={showEvents}
        onToast={toast.show}
      />
    </div>
  );
}
