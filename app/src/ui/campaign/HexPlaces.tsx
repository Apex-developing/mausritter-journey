import { useState } from 'react';
import { hearRumour, log, patchHex, rollEncounterEntry, travelTime, type Campaign } from '../../core/campaign';
import { advanceTurn, advanceWatch } from '../../core/clock';
import { roll } from '../../core/dice';
import { clueRoll, exploreRoll, findRoll, forage, treasureGrants } from '../../core/encounter';
import { distance } from '../../core/hex';
import { setStat } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import type { Encounter } from '../../core/sitegen';
import { SAFE_DETAILS } from '../../data/world';
import { encounterText, rumourText, wt } from '../../data/worldText';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { applyEvents } from './clockText';
import { applyGrants, localPlayers } from './grants';
import { clearCondition } from './partyNeeds';
import s from './CampaignMap.module.css';

const short = (t: string) => t.replace(/\s*\(.*\)$/, '');

/**
 * Місця на гексі, де стоїть група (SPEC 6.8): орієнтир і деталь досліджуються окремо,
 * кожне один раз; кожен результат щось змінює в грі й записується в картку гекса.
 * Також — пошук провізії (с. 11) і безпечний відпочинок.
 */
export function HexPlaces({
  campaign,
  hexN,
  onEncounter,
  onEvents,
}: {
  campaign: Campaign;
  hexN: number;
  onEncounter: (e: Encounter, source: string, level?: number) => void;
  onEvents: (texts: string[], encounters?: Encounter[]) => void;
}) {
  const mutate = useCampaigns((st) => st.mutate);
  const mice = useMice((st) => st.mice);
  const players = localPlayers(campaign, mice);
  const [whoId, setWhoId] = useState('');
  const who = mice[whoId] ?? players[0];
  const [result, setResult] = useState<{ place: string; lines: string[]; prompt?: string } | null>(null);
  const hex = campaign.world.hexes[hexN - 1];
  const hs = campaign.hexes[hexN];
  const explored = hs.explored ?? [];
  const wilderness = hex.settlement === undefined;
  const isSettlementOrSite = hex.settlement !== undefined || !!hex.site;

  const places = [
    { key: 'landmark', title: hs.landmarkText || wt(hex.landmarkId) },
    ...(!isSettlementOrSite ? [{ key: 'detail', title: short(hs.detailText || wt(hex.detailId)) }] : []),
  ];

  /** Запис у картку гекса — щоб знайдене не губилося після закриття вікна. */
  const note = (text: string) =>
    mutate(campaign.id, (c) => patchHex(c, hexN, { found: [...(c.hexes[hexN].found ?? []), text] }));

  /** Дослідити місце: година (6 ходів) і к6 за таблицею дослідження. */
  const explore = (key: string, title: string) => {
    const rng = createRng(randomSeed());
    const r = exploreRoll(rng);
    let found: Encounter | null = null;
    mutate(campaign.id, (c) => {
      let next = patchHex(c, hexN, { explored: [...explored, key] });
      for (let i = 0; i < 6; i++) next = { ...next, clock: advanceTurn(rng, next.clock, { lit: false }).clock };
      if (r.kind === 'encounter' || r.kind === 'omen') found = rollEncounterEntry(next, rng);
      if (r.kind === 'rumour') next = hearRumour(next, roll(rng, 6));
      return log(next, `Дослідили «${title}» (к6 = ${r.n}).`, 'find');
    });
    // Питання з таблиці деталей (с. 27) — підказка для уяви, не кидок.
    const prompt = key === 'detail' ? wt(hex.detailId).match(/\((.*)\)/)?.[1] : undefined;
    const lines: string[] = [];
    const enc = found as Encounter | null;

    if (r.kind === 'encounter' && enc) {
      note(`${title}: зустріч — ${encounterText(enc)}`);
      setResult({ place: title, lines: [`к6 = ${r.n}: тут хтось є!`], prompt });
      onEncounter(enc, `Біля «${title}»`);
      return;
    }
    if (r.kind === 'omen' && enc) {
      lines.push(`к6 = ${r.n}: сліди — ${encounterText(enc)} десь поблизу. Варто бути обережними.`);
      note(`${title}: сліди — ${encounterText(enc)}`);
    } else if (r.kind === 'find' && who) {
      const got = applyGrants(campaign.id, who.id, treasureGrants(rng, findRoll(rng)), `Знахідка біля «${title}»`);
      lines.push(`к6 = ${r.n}: знахідка!`, ...got);
      note(`${title}: ${got.join('; ')}`);
      haptic('success');
    } else if (r.kind === 'rumour') {
      const c = useCampaigns.getState().campaigns[campaign.id];
      const last = c.rumoursHeard[c.rumoursHeard.length - 1];
      const rumour = c.world.rumours.find((x) => x.n === last);
      const text = rumour ? rumourText(c.world, rumour) : '';
      lines.push(`к6 = ${r.n}: тут говорять про інше місце.`, text, rumour ? `Гекс ${rumour.hexN} позначено на мапі.` : '');
      if (rumour) note(`${title}: чутка про гекс ${rumour.hexN}`);
    } else {
      lines.push(...clue(rng, title));
    }
    setResult({ place: title, lines, prompt });
  };

  /** Зачіпка к6: стежка, мешканець, схованка або затишна місцина (SPEC 6.8). */
  const clue = (rng: ReturnType<typeof createRng>, title: string): string[] => {
    const c = clueRoll(rng);
    const head = `Зачіпка (к6 = ${c.n}):`;
    if (c.kind === 'trail') {
      const camp = useCampaigns.getState().campaigns[campaign.id];
      const here = camp.world.hexes[hexN - 1];
      const target = camp.world.hexes
        .filter((h) => camp.hexes[h.n].state === 'hidden' && (h.site || h.settlement !== undefined || h.role === 'safe'))
        .sort((a, b) => distance(a, here) - distance(b, here))[0];
      if (target) {
        mutate(campaign.id, (x) => patchHex(x, target.n, { state: 'known' }));
        note(`${title}: стежка до гекса ${target.n}`);
        return [head, `стежка веде до гекса ${target.n} (${wt(target.landmarkId)}) — він тепер позначений на мапі.`];
      }
    }
    if (c.kind === 'traveller' || c.kind === 'trail') {
      note(`${title}: мешканець, що любить поговорити`);
      onEncounter({ n: 0, creatureId: 'creature.mouse', variant: roll(rng, 6), activityId: `activity.${roll(rng, 12)}` }, `Мешканець біля «${title}»`, 4);
      return [head, 'тут хтось живе чи відпочиває — і охоче розмовляє.'];
    }
    if (c.kind === 'cache' && who) {
      const got = applyGrants(campaign.id, who.id, treasureGrants(rng, findRoll(rng)), `Схованка біля «${title}»`);
      note(`${title}: схованка — ${got.join('; ')}`);
      return [head, 'стара схованка!', ...got];
    }
    mutate(campaign.id, (x) => patchHex(x, hexN, { restSpot: true }));
    note(`${title}: затишна місцина для відпочинку`);
    return [head, 'затишна захищена місцина — тепер тут можна відпочити без зустрічей.'];
  };

  const doForage = () => {
    if (!who) return;
    const rng = createRng(randomSeed());
    const f = forage(rng);
    let texts: string[] = [];
    let encounters: Encounter[] = [];
    mutate(campaign.id, (c) => {
      const t = travelTime(c, 1, rng);
      const ev = applyEvents(t.campaign, t.events, rng);
      texts = ev.texts;
      encounters = ev.encounters;
      return ev.campaign;
    });
    const got = applyGrants(campaign.id, who.id, [f.grant], 'Пошук провізії');
    setResult({ place: 'Пошук провізії (варта)', lines: [`Знайдено пайок на ${f.uses} ${f.uses === 1 ? 'витрату' : 'витрати'} (к3).`, ...got] });
    onEvents(texts, encounters);
    haptic('success');
  };

  const safeRest = () => {
    const rng = createRng(randomSeed());
    for (const m of players) useMice.getState().mutate(m.id, (x) => setStat(x, 'hp', 'current', x.hp.max));
    clearCondition(campaign, 'condition.exhausted');
    mutate(campaign.id, (c) => {
      const r = advanceWatch(rng, c.clock, { wilderness: false, resting: true });
      return applyEvents(log({ ...c, clock: r.clock }, `Відпочинок у безпечному місці гекса ${hexN}: усі ПЗ, без зустрічей.`, 'camp'), r.events, rng).campaign;
    });
    setResult({ place: 'Відпочинок', lines: ['Варта спокійного відпочинку: усі ПЗ відновлено, Виснажений знято, зустрічей немає.'] });
  };

  const canRestSafely = wilderness && (SAFE_DETAILS.has(hex.detailId) || hs.restSpot);

  return (
    <div className={s.block}>
      <h3>Місця на гексі</h3>
      {players.length > 1 && (
        <label className={s.field}>
          Хто шукає й отримує знахідки
          <select value={who?.id} onChange={(e) => setWhoId(e.target.value)}>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {places.map((p) => (
        <div key={p.key} className={s.placeRow}>
          <span>{p.title}</span>
          {explored.includes(p.key) ? (
            <span className={s.muted}>досліджено</span>
          ) : (
            <Button variant="ghost" onClick={() => explore(p.key, p.title)}>
              Дослідити (година)
            </Button>
          )}
        </div>
      ))}
      <div className={s.row}>
        {wilderness && (
          <Button variant="ghost" onClick={doForage} disabled={!who}>
            Шукати провізію (варта)
          </Button>
        )}
        {canRestSafely && (
          <Button variant="ghost" onClick={safeRest}>
            Відпочити тут (без зустрічей)
          </Button>
        )}
      </div>
      {result && (
        <div className={s.result}>
          <strong>{result.place}</strong>
          {result.lines.filter(Boolean).map((l, i) => (
            <p key={i}>{l}</p>
          ))}
          {result.prompt && <p className={s.muted}>Для уяви: {result.prompt}</p>}
        </div>
      )}
    </div>
  );
}
