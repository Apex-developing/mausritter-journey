import { useState } from 'react';
import { log, travelTime, type Campaign } from '../../core/campaign';
import { advanceTurn, advanceWatch, type ClockEvent } from '../../core/clock';
import { roll, rollD66, rollPick, rollSum } from '../../core/dice';
import { oracleYesNo } from '../../core/encounter';
import { setStat } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { WATCH_NAMES, applyEvents, clockLine } from './clockText';
import { clearCondition, eatTogether, partyMice } from './partyNeeds';
import type { Encounter } from '../../core/sitegen';
import { wt } from '../../data/worldText';
import { useSettings } from '../../state/settings';
import type { CardOpen } from './cardSection';
import { SoloGuide } from '../guide/SoloGuide';
import { JournalSheet } from './Journal';
import { IconCamp, IconHere, IconLog, IconOracle, IconTravel } from './icons';
import { nextStep } from './nextStep';
import { DIR_ARROWS, DIR_NAMES, exits } from './travel';
import s from './Tracker.module.css';


/**
 * Трекер і панель дій (SPEC 6.6): час, підказка «Що далі?» і п'ять дій мапи —
 * гекс під ногами, подорож, табір, оракул, журнал. У поселенні — ще послуги одним дотиком.
 */
export function Tracker({
  campaign,
  onEvents,
  onHere,
  onRumours,
  onGo,
}: {
  campaign: Campaign;
  onEvents: (texts: string[], encounters?: Encounter[]) => void;
  /** Відкрити картку гекса, де стоїть група. */
  onHere: (open?: CardOpen) => void;
  onRumours: () => void;
  onGo: (n: number) => void;
}) {
  const mutate = useCampaigns((st) => st.mutate);
  const mice = useMice((st) => st.mice);
  const hintsOn = useSettings((st) => st.hints);
  const [panel, setPanel] = useState<'travel' | 'camp' | 'dice' | 'log' | 'guide' | null>(null);
  // Сховану підказку не показуємо, доки порада не зміниться.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const id = campaign.id;

  const nextWatch = () => {
    const rng = createRng(randomSeed());
    let texts: string[] = [];
    let encounters: Encounter[] = [];
    mutate(id, (c) => {
      const t = travelTime(c, 1, rng);
      const r = applyEvents(t.campaign, t.events, rng);
      texts = r.texts;
      encounters = r.encounters;
      return r.campaign;
    });
    onEvents(texts, encounters);
  };

  const rest = (kind: 'short' | 'long' | 'full') => {
    const rng = createRng(randomSeed());
    const mm = useMice.getState();
    const party = partyMice(campaign, mm.mice);
    const lines: string[] = [];
    for (const m of party) {
      mm.mutate(m.id, (x) => {
        if (kind === 'short') {
          const heal = roll(rng, 6) + 1;
          lines.push(`${x.name}: +${heal} ПЗ`);
          return setStat(x, 'hp', 'current', x.hp.current + heal);
        }
        if (kind === 'long') {
          if (x.hp.current < x.hp.max) {
            lines.push(`${x.name}: усі ПЗ`);
            return setStat(x, 'hp', 'current', x.hp.max);
          }
          lines.push(`${x.name}: ПЗ повні — відновіть к6 одного атрибута на листі`);
          return null;
        }
        lines.push(`${x.name}: усі ПЗ і атрибути`);
        const pay = x.kind === 'player' ? Math.min(20, x.pips) : 0;
        return {
          ...x,
          pips: x.pips - pay,
          hp: { ...x.hp, current: x.hp.max },
          str: { ...x.str, current: x.str.max },
          dex: { ...x.dex, current: x.dex.max },
          wil: { ...x.wil, current: x.wil.max },
        };
      });
    }
    if (kind !== 'short') clearCondition(campaign, 'condition.exhausted');
    let texts: string[] = [];
    mutate(id, (c) => {
      let clock = c.clock;
      let events: ClockEvent[] = [];
      if (kind === 'short') ({ clock, events } = advanceTurn(rng, clock, { lit: false }));
      else if (kind === 'long') ({ clock, events } = advanceWatch(rng, clock, { wilderness: false, resting: true }));
      else for (let i = 0; i < 28; i++) {
        const r = advanceWatch(rng, { ...clock, ateToday: true }, { wilderness: false, resting: true });
        clock = r.clock;
        events = r.events.filter((e) => e.kind === 'weather' || e.kind === 'newDay').slice(-2);
      }
      const name = { short: 'Короткий відпочинок', long: 'Тривалий відпочинок', full: 'Повний відпочинок (тиждень, 20 з)' }[kind];
      const r = applyEvents(log({ ...c, clock }, `${name}: ${lines.join('; ') || 'немає мишенят на цьому пристрої'}.`, 'camp'), events, rng);
      texts = [name, ...r.texts];
      return r.campaign;
    });
    onEvents(texts);
    setPanel(null);
    haptic('success');
  };

  const here = campaign.world.hexes[campaign.partyHex - 1];
  const settlement = here.settlement !== undefined ? campaign.world.settlements[here.settlement] : null;
  const inSettlement = !!settlement;
  const k = campaign.clock;
  const gm = campaign.gmView;
  const hasPlayers = campaign.playerIds.some((pid) => mice[pid]);
  const sv = settlement?.services ?? [];
  const hereLabel = gm ? 'Гекс' : settlement ? 'Поселення' : here.site ? 'Локація' : 'Дослідити';

  const hint = hintsOn ? nextStep(campaign, mice) : null;
  const showHint = !!hint && hint.text !== dismissed;
  const doHint = () => {
    if (!hint) return;
    if (hint.action === 'here') onHere();
    else if (hint.action === 'rumours') onRumours();
    else setPanel(hint.action);
  };

  return (
    <div className={s.bar}>
      {showHint && hint && (
        <div className={s.hint} role="status">
          <button className={s.hintBody} onClick={doHint}>
            <span className={s.hintKicker}>Що далі?</span> {hint.text} <span className={s.hintGo}>{hint.label} →</span>
          </button>
          <button className={s.hintClose} aria-label="Сховати підказку" onClick={() => setDismissed(hint.text)}>
            ✕
          </button>
        </div>
      )}

      <div className={s.status}>
        <button
          className={s.time}
          aria-live="polite"
          title="Змінити пору року"
          onClick={() => {
            const order = ['spring', 'summer', 'autumn', 'winter'] as const;
            mutate(id, (c) => {
              const season = order[(order.indexOf(c.clock.season) + 1) % 4];
              return log({ ...c, clock: { ...c.clock, season } }, `Настала нова пора року.`, 'time');
            });
          }}
        >
          <span className={s.watchDots} aria-hidden>
            {[0, 1, 2, 3].map((w) => (
              <span key={w} className={w === k.watch ? s.dotOn : s.dot} title={WATCH_NAMES[w]} />
            ))}
          </span>
          {clockLine(campaign)}
        </button>
        {settlement && hasPlayers && !gm && (
          <div className={s.context} aria-label={`Послуги поселення`}>
            {(sv.includes('service.inn') || sv.includes('service.lodging')) && (
              <button className={s.chip} onClick={() => onHere({ section: 'services' })}>
                Корчма
              </button>
            )}
            {sv.includes('service.shop') && (
              <button className={s.chip} onClick={() => onHere({ section: 'services', service: 'shop' })}>
                Крамниця
              </button>
            )}
            {(sv.some((x) => x.startsWith('service.hire')) || campaign.freeHireSearch) && (
              <button className={s.chip} onClick={() => onHere({ section: 'services', service: 'hire' })}>
                Найм
              </button>
            )}
          </div>
        )}
      </div>

      <nav className={s.actions} aria-label="Дії">
        <button className={s.action} onClick={() => onHere()}>
          <IconHere />
          {hereLabel}
        </button>
        <button className={s.action} onClick={() => setPanel('travel')}>
          <IconTravel />
          Подорож
        </button>
        <button className={s.action} onClick={() => setPanel('camp')}>
          <IconCamp />
          Табір
          {!k.ateToday && k.watch >= 2 && <span className={s.badge} aria-label="ще не їли" />}
        </button>
        <button className={s.action} onClick={() => setPanel('dice')}>
          <IconOracle />
          {campaign.mode === 'oracle' ? 'Оракул' : 'Кубики'}
        </button>
        <button className={s.action} onClick={() => setPanel('log')}>
          <IconLog />
          Журнал
        </button>
      </nav>

      <Sheet open={panel === 'travel'} title="Подорож" onClose={() => setPanel(null)}>
        <p className={s.muted}>Куди йти з гекса {campaign.partyHex}? Перехід забирає варту, складна місцевість — дві. Дорогою можлива зустріч.</p>
        <div className={s.compass}>
          {exits(campaign).map((e) => {
            const st = e.hex ? campaign.hexes[e.hex.n] : null;
            const seen = !!st && (st.state === 'revealed' || gm);
            const what = !e.hex
              ? 'край мапи'
              : seen
                ? `${st?.landmarkText || wt(e.hex.landmarkId)} · ${wt(e.hex.type).toLowerCase()}${e.hex.difficult ? ' · 2 варти' : ''}`
                : st?.state === 'known'
                  ? 'позначено на мапі'
                  : 'туман';
            return (
              <button
                key={e.dir}
                className={`${s.exit} ${st?.state === 'known' ? s.exitKnown : ''}`}
                disabled={!e.hex}
                onClick={() => {
                  if (!e.hex) return;
                  setPanel(null);
                  onGo(e.hex.n);
                }}
              >
                <span className={s.exitDir}>
                  {DIR_ARROWS[e.dir]} {DIR_NAMES[e.dir]}
                  {e.hex && <span className={s.exitN}> · {e.hex.n}</span>}
                </span>
                <span className={s.exitWhat}>{what}</span>
              </button>
            );
          })}
        </div>
        <p className={s.muted}>Можна й просто торкнутися сусіднього гекса на мапі.</p>
      </Sheet>

      <Sheet open={panel === 'camp'} title="Табір" onClose={() => setPanel(null)}>
        <div className={s.restList}>
          <Button
            disabled={k.ateToday}
            onClick={() => {
              onEvents(['Група поїла', ...eatTogether(id)]);
              setPanel(null);
              haptic('success');
            }}
          >
            {k.ateToday ? 'Сьогодні вже поїли' : 'Поїсти: по витраті їжі на мишеня'}
          </Button>
          <p className={s.muted}>Без їжі за добу — стан Голодний (с. 11).</p>
          <h3 className={s.h}>Відпочинок</h3>
          <Button variant="ghost" onClick={() => rest('short')}>
            Короткий: 1 хід, к6+1 ПЗ
          </Button>
          <Button variant="ghost" onClick={() => rest('long')}>
            Тривалий: 1 варта, усі ПЗ
          </Button>
          <Button variant="ghost" disabled={!inSettlement} onClick={() => rest('full')}>
            Повний: тиждень у поселенні, 20 з
          </Button>
          {!inSettlement && <p className={s.muted}>Повний відпочинок — лише в поселенні.</p>}
          <h3 className={s.h}>Час</h3>
          <Button
            variant="ghost"
            onClick={() => {
              setPanel(null);
              nextWatch();
            }}
          >
            Перечекати варту →
          </Button>
        </div>
      </Sheet>

      <DicePanel campaign={campaign} open={panel === 'dice'} onClose={() => setPanel(null)} onGuide={() => setPanel('guide')} />
      <Sheet open={panel === 'guide'} title="Як грати соло" onClose={() => setPanel(null)}>
        <SoloGuide />
      </Sheet>

      <JournalSheet campaign={campaign} open={panel === 'log'} onClose={() => setPanel(null)} />
    </div>
  );
}

const DICE = [4, 6, 8, 10, 12, 20];
const ORACLE = ['', 'Ні, і стало гірше', 'Ні', 'Ні, але є щось на вашу користь', 'Так, але є ускладнення', 'Так', 'Так, і навіть краще'];

/** Кубики (SPEC 6.6): застосунок кидає або гравець вводить результат справжніх кубиків. */
function DicePanel({ campaign, open, onClose, onGuide }: { campaign: Campaign; open: boolean; onClose: () => void; onGuide: () => void }) {
  const mutate = useCampaigns((st) => st.mutate);
  const [last, setLast] = useState<string | null>(null);
  const [secret, setSecret] = useState(false);
  const [manual, setManual] = useState('');
  const [target, setTarget] = useState(10);
  const physical = campaign.settings.dice === 'physical';
  const gm = campaign.gmView;

  const record = (text: string) => {
    setLast(text);
    mutate(campaign.id, (c) => log(c, text, 'roll', gm && secret));
    haptic('tap');
  };
  const rng = () => createRng(randomSeed());

  return (
    <Sheet open={open} title="Кубики" onClose={onClose}>
      <div className={s.diceTop}>
        <label className={s.switch}>
          <input
            type="checkbox"
            checked={physical}
            onChange={(e) => mutate(campaign.id, (c) => ({ ...c, settings: { ...c.settings, dice: e.target.checked ? 'physical' : 'app' } }))}
          />
          Кидаю справжні кубики
        </label>
        {gm && (
          <label className={s.switch}>
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
            Потай (лише для Майстра)
          </label>
        )}
      </div>

      {physical ? (
        <div className={s.row}>
          <input className={s.num} inputMode="numeric" placeholder="Результат" value={manual} onChange={(e) => setManual(e.target.value)} />
          <Button disabled={!manual} onClick={() => { record(`Кидок на столі: ${manual}`); setManual(''); }}>
            Записати
          </Button>
        </div>
      ) : (
        <>
          <div className={s.dice}>
            {DICE.map((d) => (
              <button key={d} className={s.die} onClick={() => record(`к${d} = ${roll(rng(), d)}`)}>
                к{d}
              </button>
            ))}
            <button className={s.die} onClick={() => record(`2к6 = ${rollSum(rng(), 2, 6)}`)}>
              2к6
            </button>
            <button className={s.die} onClick={() => record(`к66 = ${rollD66(rng())}`)}>
              к66
            </button>
          </div>
          <div className={s.row}>
            <span>Перевірка: к20 ≤</span>
            <input className={s.num} type="number" min={1} max={20} value={target} onChange={(e) => setTarget(Number(e.target.value) || 1)} />
            {(['normal', 'low', 'high'] as const).map((p) => (
              <Button
                key={p}
                variant="ghost"
                onClick={() => {
                  const r = rollPick(rng(), 20, p);
                  record(`Перевірка ${target}${p === 'low' ? ' з Перевагою' : p === 'high' ? ' з Перешкодою' : ''}: к20 = ${r} — ${r <= target ? 'успіх' : 'невдача'}`);
                }}
              >
                {p === 'normal' ? 'Кинути' : p === 'low' ? 'Перевага' : 'Перешкода'}
              </Button>
            ))}
          </div>
        </>
      )}
      {!physical && (
        <div className={s.oracle}>
          <strong>Питання до оракула</strong>
          <p className={s.muted}>
            Для гри без Майстра: поставте вголос питання, на яке можна відповісти «так» чи «ні» («Чи є в хатині хтось?»,
            «Чи міст витримає?»), оберіть, наскільки це ймовірно, — і прийміть відповідь як факт світу.
          </p>
          <div className={s.row}>
            {(['unlikely', 'even', 'likely'] as const).map((l) => (
              <Button
                key={l}
                variant="ghost"
                onClick={() => {
                  const n = oracleYesNo(rng(), l);
                  record(`Оракул (${l === 'unlikely' ? 'малоймовірно' : l === 'likely' ? 'ймовірно' : '50 на 50'}), к6 = ${n}: ${ORACLE[n]}`);
                }}
              >
                {l === 'unlikely' ? 'Малоймовірно' : l === 'likely' ? 'Ймовірно' : '50 на 50'}
              </Button>
            ))}
          </div>
          <Button variant="ghost" onClick={onGuide}>
            Як грати соло?
          </Button>
        </div>
      )}
      {last && <p className={s.last}>{last}</p>}
    </Sheet>
  );
}
