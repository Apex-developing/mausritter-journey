import { useState } from 'react';
import { log, moveToRoom, pathToRoom, patchRoom, roomDepths, searchSecrets, siteAdjacency, siteTurn, type Campaign } from '../../core/campaign';
import { roll } from '../../core/dice';
import { createRng, randomSeed } from '../../core/rng';
import { creatureById } from '../../data/world';
import { CREATURE_TEXT, FACTION_TEXT } from '../../data/uk/world';
import { creatureName, encounterText, siteLines, treasureText, wt } from '../../data/worldText';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { useToast } from '../Toast';
import { applyEvents, clockLine } from './clockText';
import { CombatPanel, CombatSetup } from './CombatPanel';
import { EncounterPanel, type EncounterState } from './EncounterPanel';
import { applyGrants, localPlayers } from './grants';
import { treasureGrants } from '../../core/encounter';
import { useMice } from '../../state/mice';
import s from './SiteView.module.css';
import { MenuButton } from '../nav';

const COL = 120;
const ROW = 90;
const R = 30;

/**
 * Екран локації (SPEC 6.5): кімнати як вузли графа. Видно відкриті кімнати
 * і двері до сусідніх; таємні проходи — лише знайдені (Майстер бачить усе).
 */
export function SiteView({ campaign }: { campaign: Campaign }) {
  const mutate = useCampaigns((st) => st.mutate);
  const toast = useToast();
  const site = campaign.world.sites.find((x) => x.id === campaign.currentSite)!;
  const st = campaign.sites[site.id];
  const gm = campaign.gmView;
  const [roomCard, setRoomCard] = useState<number | null>(null);
  const [encounter, setEncounter] = useState<string | null>(null);
  const [meet, setMeet] = useState<EncounterState | null>(null);
  const [fight, setFight] = useState<{ open: boolean; preset?: { creatureId: string; variant: number } }>({ open: false });
  const mice = useMice((st) => st.mice);
  const players = localPlayers(campaign, mice);
  const [takerId, setTakerId] = useState('');
  const taker = mice[takerId] ?? players[0];

  // Розкладка: стовпчик — глибина від входу, рядок — порядок у стовпчику.
  const depth = roomDepths(site);
  const columns = new Map<number, number[]>();
  for (const r of site.rooms) {
    const d = depth.get(r.i) ?? 0;
    columns.set(d, [...(columns.get(d) ?? []), r.i]);
  }
  const pos = new Map<number, { x: number; y: number }>();
  for (const [d, list] of columns) list.forEach((i, k) => pos.set(i, { x: 60 + d * COL, y: 60 + k * ROW }));
  const width = 60 * 2 + Math.max(...columns.keys()) * COL;
  const height = 60 * 2 + (Math.max(...[...columns.values()].map((l) => l.length)) - 1) * ROW;

  const adj = siteAdjacency(site, st.secretsFound, gm);
  const seen = (i: number) => gm || st.rooms[i].state !== 'hidden';
  // Двері: невідкрита кімната поруч із відкритою видна як «?».
  const door = (i: number) => !seen(i) && [...(adj.get(i) ?? [])].some(seen);
  const visibleRoom = (i: number) => seen(i) || door(i);

  const tapRoom = (i: number) => {
    // Поточна кімната або в режимі Майстра — просто картка; інакше йдемо туди.
    if (i === st.partyRoom || gm) {
      setRoomCard(i);
      return;
    }
    moveTo(i);
  };

  /** Кожна основна дія в локації — хід трекера (с. 20): світло, зустрічі, варти. */
  const tick = (c: Campaign) => {
    const rng = createRng(randomSeed());
    const t = siteTurn(c, rng);
    const r = applyEvents(t.campaign, t.events, rng);
    if (r.texts.length) setTimeout(() => toast.show(r.texts.join(' ')), 0);
    return r.campaign;
  };

  const moveTo = (i: number) => {
    const path = pathToRoom(campaign, site.id, i);
    if (!path) {
      toast.show('Туди немає відомого проходу');
      return;
    }
    // Кожен крок шляху — основна дія і хід трекера (с. 20).
    for (const step of path) {
      mutate(campaign.id, (c) => {
        const res = moveToRoom(c, site.id, step);
        return 'campaign' in res ? tick(res.campaign) : null;
      });
    }
    if (path.length > 1) toast.show(`Шлях через ${path.length - 1} відкрит${path.length === 2 ? 'у кімнату' : 'і кімнати'}: ${path.length} ходи`);
    haptic('press');
    setRoomCard(i);
  };

  const rollEncounter = () => {
    const rng = createRng(randomSeed());
    const d = roll(rng, 6);
    if (d === 1) {
      const e = site.encounters[roll(rng, 6) - 1];
      setMeet({ creatureId: e.creatureId, variant: e.variant, activityId: e.activityId, source: 'Зустріч у локації' });
      mutate(campaign.id, (c) => log(c, `Зустріч у локації: ${encounterText(e)}`, 'fight'));
      haptic('warning');
    } else if (d === 2) {
      setEncounter('Знамення: сліди, звуки чи запах того, хто тут живе.');
    } else setEncounter(`к6 = ${d}: усе тихо.`);
  };

  const room = roomCard !== null ? site.rooms[roomCard] : null;
  const rs = roomCard !== null ? st.rooms[roomCard] : null;
  const creature = room?.creature && creatureById.get(room.creature.creatureId);

  return (
    <div className={`${s.wrap} ${gm ? s.gm : ''}`}>
      <div className={s.top}>
        <MenuButton />
        <div>
          <h2 className={s.title}>{wt(site.structureId)}</h2>
          <p className={s.sub}>{clockLine(campaign)}</p>
          <p className={s.sub}>
            Ходів у локації {st.turns} · кімнат відкрито {Object.values(st.rooms).filter((r) => r.state !== 'hidden').length} з {site.rooms.length}
          </p>
        </div>
        <div className={s.actions}>
          <Button variant={campaign.lit ? 'primary' : 'ghost'} onClick={() => mutate(campaign.id, (c) => ({ ...c, lit: !c.lit }))}>
            {campaign.lit ? 'Світло горить' : 'Без світла'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              let found = 0;
              mutate(campaign.id, (c) => {
                const r = searchSecrets(c, site.id);
                found = r.found;
                return tick(r.campaign);
              });
              toast.show(found ? 'Знайдено таємний прохід!' : 'Нічого не знайшли (минув хід)');
            }}
          >
            Шукати таємне
          </Button>
          <Button variant="ghost" onClick={rollEncounter}>
            Кидок на зустріч
          </Button>
          <Button variant="danger" onClick={() => mutate(campaign.id, (c) => log({ ...c, currentSite: null }, 'Група вийшла з локації.', 'travel'))}>
            Вийти
          </Button>
        </div>
      </div>

      {gm && (
        <p className={s.gmNote}>
          {siteLines(site).secret}{' '}
          Фракції: {site.factions.map((f) => FACTION_TEXT[f]?.name).join(' проти ')}.
        </p>
      )}

      <div className={s.graphScroll}>
        <svg width={width} height={height} className={s.graph} role="img" aria-label="Схема кімнат">
          {site.links.map((l) => {
            if (!visibleRoom(l.a) || !visibleRoom(l.b)) return null;
            if (l.secret && !gm && !st.secretsFound.includes(`${l.a}-${l.b}`)) return null;
            const a = pos.get(l.a)!;
            const b = pos.get(l.b)!;
            return <line key={`${l.a}-${l.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={l.secret ? s.secret : s.link} />;
          })}
          {site.rooms.map((r) => {
            if (!visibleRoom(r.i)) return null;
            const p = pos.get(r.i)!;
            const state = seen(r.i) ? st.rooms[r.i].state : 'door';
            const here = st.partyRoom === r.i;
            return (
              <g key={r.i} className={`${s.room} ${s[state]} ${here ? s.here : ''}`} onClick={() => tapRoom(r.i)} role="button" aria-label={`Кімната ${r.i + 1}`}>
                <circle cx={p.x} cy={p.y} r={R} />
                <text x={p.x} y={p.y + 6} textAnchor="middle">
                  {state === 'door' ? '?' : r.i + 1}
                </text>
                {site.entrances.includes(r.i) && (
                  <text x={p.x} y={p.y - R - 6} textAnchor="middle" className={s.entrance}>
                    вхід
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {campaign.combat?.enemies && <CombatPanel campaign={campaign} onEnd={(l) => l.length && toast.show(l.join('; '))} />}
      {toast.node}
      <EncounterPanel
        campaign={campaign}
        encounter={meet}
        onClose={() => setMeet(null)}
        onFight={(e) => setFight({ open: true, preset: { creatureId: e.creatureId, variant: e.variant } })}
      />
      <CombatSetup key={fight.preset?.creatureId ?? 'free'} campaign={campaign} open={fight.open} preset={fight.preset} onClose={() => setFight({ open: false })} />

      <Sheet open={!!encounter} title="Кидок на зустріч" onClose={() => setEncounter(null)}>
        <p>{encounter}</p>
      </Sheet>

      <Sheet open={!!room} title={room ? `Кімната ${room.i + 1}: ${wt(`room.${room.kind}`)}` : ''} onClose={() => setRoomCard(null)}>
        {room && rs && (
          <div className={s.card}>
            <p>{wt(room.contentId)}</p>
            {room.creature && creature && (
              <div className={s.block}>
                <h3>{creatureName(room.creature.creatureId, room.creature.variant)}</h3>
                <p className={s.muted}>
                  {creature.hp} ПЗ, СИЛ {creature.str}, МОТ {creature.dex}, ВОЛ {creature.wil}
                  {creature.armour ? `, Захист ${creature.armour}` : ''}. Атаки: {creature.attack}.
                </p>
                <p className={s.muted}>{CREATURE_TEXT[room.creature.creatureId]?.wants}</p>
                {rs.state !== 'cleared' && (
                  <div className={s.row}>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setRoomCard(null);
                        setMeet({ creatureId: room.creature!.creatureId, variant: room.creature!.variant, source: `Кімната ${room.i + 1}` });
                      }}
                    >
                      Підійти (реакція)
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        setRoomCard(null);
                        setFight({ open: true, preset: { creatureId: room.creature!.creatureId, variant: room.creature!.variant } });
                      }}
                    >
                      Бій
                    </Button>
                  </div>
                )}
              </div>
            )}
            {room.treasure.length > 0 && (
              <div className={s.block}>
                <h3>Скарб</h3>
                {players.length > 1 && (
                  <select className={s.taker} value={taker?.id} onChange={(e) => setTakerId(e.target.value)} aria-label="Хто бере скарб">
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        Бере: {p.name}
                      </option>
                    ))}
                  </select>
                )}
                <ul className={s.treasure}>
                  {room.treasure.map((t, k) => (
                    <li key={k} className={rs.taken.includes(k) ? s.taken : ''}>
                      {treasureText(t)}
                      {!rs.taken.includes(k) && (
                        <Button
                          variant="ghost"
                          disabled={!taker}
                          onClick={() => {
                            mutate(campaign.id, (c) => patchRoom(c, site.id, room.i, { taken: [...rs.taken, k] }));
                            const got = applyGrants(campaign.id, taker!.id, treasureGrants(createRng(randomSeed()), t), `Скарб у кімнаті ${room.i + 1}`);
                            toast.show(got.join('; '));
                            haptic('success');
                          }}
                        >
                          Забрати
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <label className={s.field}>
              Нотатки
              <textarea
                defaultValue={rs.notes}
                key={`r${room.i}`}
                onBlur={(e) => e.target.value !== rs.notes && mutate(campaign.id, (c) => patchRoom(c, site.id, room.i, { notes: e.target.value }))}
              />
            </label>
            <div className={s.row}>
              {rs.state !== 'cleared' ? (
                <Button onClick={() => mutate(campaign.id, (c) => patchRoom(c, site.id, room.i, { state: 'cleared' }))}>Кімнату пройдено</Button>
              ) : (
                <Button variant="ghost" onClick={() => mutate(campaign.id, (c) => patchRoom(c, site.id, room.i, { state: 'revealed' }))}>
                  Позначити непройденою
                </Button>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
