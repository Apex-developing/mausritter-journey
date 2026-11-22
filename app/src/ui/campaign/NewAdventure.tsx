import { useMemo, useState } from 'react';
import { createCampaign, hearRumour, log, type ExternalMouse } from '../../core/campaign';
import { generateMouse } from '../../core/character';
import { roll } from '../../core/dice';
import { stat } from '../../core/model';
import { createRng, randomSeed } from '../../core/rng';
import { DEFAULT_HOUSE_RULES, generateWorld, type HouseRules } from '../../core/worldgen';
import { PREGENS, instantiatePregen } from '../../data/pregens';
import { backgroundName } from '../../data/text';
import type { Season } from '../../data/world';
import { questText, rumourText, settlementName, tavernName } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { playersOf, useMice } from '../../state/mice';
import { useSettings } from '../../state/settings';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { WorldDetails } from '../world/WorldDetails';
import { SEASON_NAMES } from './clockText';
import s from './NewAdventure.module.css';

const STEPS = ['Як граємо', 'Світ і квест', 'Група', 'Пролог'];

type Play = 'solo' | 'group' | 'gm';
const PLAYS: { v: Play; title: string; text: string; size: number }[] = [
  { v: 'solo', title: 'Соло', text: 'Ви самі за столом. Застосунок кидає за таблицями, відкриває гекси й відповідає оракулом.', size: 1 },
  { v: 'group', title: 'Група без Майстра', text: 'Кілька гравців, ніхто не знає світу наперед. Оракул веде всіх разом, хід передається по колу.', size: 3 },
  { v: 'gm', title: 'З Майстром', text: 'Майстер бачить увесь світ, готує мапу до гри й править її під час гри. Гравцям — лише відкрите.', size: 3 },
];

const SIZES: { r: 1 | 2 | 3 | 4; hexes: string; time: string }[] = [
  { r: 1, hexes: '7 гексів', time: 'Один вечір' },
  { r: 2, hexes: '19 гексів', time: '2–3 вечори' },
  { r: 3, hexes: '37 гексів', time: 'Кілька тижнів' },
  { r: 4, hexes: '61 гекс', time: 'Довга кампанія' },
];

/** Тип квесту — гачок із таблиці с. 25; подробиці світ доповнить сам. */
type QuestKind = 'random' | 'own' | 1 | 2 | 3 | 4 | 5 | 6;
const HOOKS: { v: QuestKind; title: string; text: string }[] = [
  { v: 'random', title: 'Випадковий', text: 'Хай вирішать кубики.' },
  { v: 1, title: 'Зниклий родич', text: 'Хтось із рідні замовника пішов і не повернувся.' },
  { v: 2, title: 'Таємне розслідування', text: 'Знатна миша просить тихо з’ясувати, що сталося.' },
  { v: 3, title: 'Компонент для закляття', text: 'Чарівникові бракує рідкісної речі.' },
  { v: 4, title: 'Біда поселення', text: 'Дому загрожує лихо, і в нього є джерело.' },
  { v: 5, title: 'Карта скарбів', text: 'Стара карта, хрестик — і чужинці на місці скарбу.' },
  { v: 6, title: 'Сховок від бурі', text: 'Насувається негода, а укриття лише одне.' },
  { v: 'own', title: 'Свій квест', text: 'Напишіть самі, що просить замовник.' },
];

const RULE_LABELS: Record<keyof HouseRules, string> = {
  settlementServices: 'Послуги поселень',
  dangerByDistance: 'Небезпека за відстанню',
  terrainCoherence: 'Зв’язність місцевості',
};

/** Місце за столом: порожнє, мишеня з цього пристрою або з іншого (лише ім'я, ПЗ і МОТ для черги). */
type Slot = { kind: 'empty' } | { kind: 'mouse'; id: string } | { kind: 'external'; ext: ExternalMouse };
const EMPTY: Slot = { kind: 'empty' };
const MAX_PARTY = 6;

/** Нова пригода (SPEC 6.4, 7.5 фаза B): як граємо → світ і квест → група з порядком ходу → пролог. */
export function NewAdventure({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [step, setStep] = useState(0);
  const [play, setPlay] = useState<Play>('solo');
  const [name, setName] = useState('');
  const [radius, setRadius] = useState<1 | 2 | 3 | 4>(2);
  const [season, setSeason] = useState<Season>('spring');
  const [kind, setKind] = useState<QuestKind>('random');
  const [ownQuest, setOwnQuest] = useState('');
  const [seed, setSeed] = useState(() => randomSeed());
  const [rules, setRules] = useState<HouseRules>(DEFAULT_HOUSE_RULES);
  const [dice, setDice] = useState<'app' | 'physical'>(() => useSettings.getState().dice);
  const [slots, setSlots] = useState<Slot[]>([EMPTY]);

  const mode = play === 'gm' ? 'gm' : 'oracle';
  const hook = typeof kind === 'number' ? kind : undefined;
  // Світ генеруємо лише на пролозі: до того соло-гравцю нема чого підглядати.
  const world = useMemo(
    () => (step === 3 ? generateWorld({ seed: seed.trim() || '1', radius, houseRules: rules, hook }) : null),
    [step, seed, radius, rules, hook],
  );

  const choosePlay = (p: Play) => {
    setPlay(p);
    // Розмір групи підлаштовуємо, лише поки ніхто не сів за стіл.
    if (slots.every((x) => x.kind === 'empty')) setSlots(Array.from({ length: PLAYS.find((x) => x.v === p)!.size }, () => EMPTY));
  };

  const quickStart = () => {
    setPlay('solo');
    const id = useMice.getState().addGenerated(generateMouse(createRng(randomSeed())));
    setSlots([{ kind: 'mouse', id }]);
    setStep(3);
  };

  const filled = slots.filter((x) => x.kind !== 'empty');

  const start = () => {
    if (!world) return;
    const playerIds = slots.flatMap((x) => (x.kind === 'mouse' ? [x.id] : []));
    const external = slots.flatMap((x) => (x.kind === 'external' ? [x.ext] : []));
    let c = createCampaign(world, {
      id: crypto.randomUUID(),
      name: name.trim() || `Пригода ${new Date().toLocaleDateString('uk')}`,
      mode,
      playerIds,
      external,
      turnOrder: slots.flatMap((x) => (x.kind === 'mouse' ? [x.id] : x.kind === 'external' ? [x.ext.id] : [])),
      season,
      dice,
      questText: kind === 'own' && ownQuest.trim() ? ownQuest.trim() : undefined,
    });
    const r = prologueRumour(world, seed);
    if (mode === 'oracle' && r) c = log(hearRumour(c, r.n), `Пролог. Чутка в дорогу: ${rumourText(world, r)}`, 'story');
    useCampaigns.getState().add(c);
    onDone();
  };

  return (
    <div className={s.page}>
      <ol className={s.steps}>
        {STEPS.map((t, i) => (
          <li key={t} className={i === step ? s.now : i < step ? s.done : ''}>
            {t}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className={s.card}>
          <h2>Як граємо?</h2>
          <div className={s.choices}>
            {PLAYS.map((p) => (
              <button key={p.v} className={play === p.v ? s.on : ''} onClick={() => choosePlay(p.v)}>
                <strong>{p.title}</strong>
                <span>{p.text}</span>
              </button>
            ))}
          </div>
          <div className={s.nav}>
            {onCancel && (
              <Button variant="ghost" onClick={onCancel}>
                Скасувати
              </Button>
            )}
            <Button variant="magic" onClick={quickStart}>
              Швидкий старт
            </Button>
            <Button onClick={() => setStep(1)}>Далі</Button>
          </div>
          <p className={s.muted}>«Швидкий старт» — соло, 19 гексів, випадковий квест і нове мишеня за правилами. Одразу до прологу.</p>
        </section>
      )}

      {step === 1 && (
        <section className={s.card}>
          <h2>Світ</h2>
          <input className={s.input} placeholder="Назва пригоди (необов’язково)" value={name} onChange={(e) => setName(e.target.value)} />
          <p className={s.label}>Розмір мапи</p>
          <div className={s.sizes}>
            {SIZES.map((z) => (
              <button key={z.r} className={radius === z.r ? s.on : ''} onClick={() => setRadius(z.r)}>
                <strong>{z.hexes}</strong>
                <span>{z.time}</span>
              </button>
            ))}
          </div>
          <p className={s.label}>Пора року</p>
          <div className={s.toggle}>
            {(['spring', 'summer', 'autumn', 'winter'] as Season[]).map((x) => (
              <button key={x} className={season === x ? s.on : ''} onClick={() => setSeason(x)}>
                {SEASON_NAMES[x]}
              </button>
            ))}
          </div>

          <h2>Квест</h2>
          <p className={s.muted}>
            {mode === 'oracle'
              ? 'Оберіть лише тип — подробиці світ доповнить сам, а прочитаєте їх у пролозі.'
              : 'Тип квесту; увесь світ Майстер побачить у пролозі.'}
          </p>
          <div className={s.hooks}>
            {HOOKS.map((h) => (
              <button key={h.v} className={kind === h.v ? s.on : ''} onClick={() => setKind(h.v)}>
                <strong>{h.title}</strong>
                <span>{h.text}</span>
              </button>
            ))}
          </div>
          {kind === 'own' && (
            <textarea
              className={s.input}
              placeholder="Що просить замовник і куди йти? Світ навколо згенерується як завжди."
              value={ownQuest}
              onChange={(e) => setOwnQuest(e.target.value)}
            />
          )}

          <details className={s.advanced}>
            <summary>Додатково: зерно світу, домашні правила, кубики</summary>
            <div className={s.row}>
              <label className={s.small}>
                Зерно
                <input className={s.seed} value={seed} onChange={(e) => setSeed(e.target.value)} />
              </label>
              <Button variant="ghost" onClick={() => setSeed(randomSeed())}>
                Нове зерно
              </Button>
            </div>
            <p className={s.muted}>Однакове зерно й розмір дають однаковий світ — так можна зіграти той самий світ на іншому пристрої.</p>
            <div className={s.rules}>
              {(Object.keys(RULE_LABELS) as (keyof HouseRules)[]).map((k) => (
                <label key={k}>
                  <input type="checkbox" checked={rules[k]} onChange={(e) => setRules({ ...rules, [k]: e.target.checked })} />
                  {RULE_LABELS[k]}
                </label>
              ))}
            </div>
            <p className={s.label}>Кубики в цій пригоді</p>
            <div className={s.toggle}>
              <button className={dice === 'app' ? s.on : ''} onClick={() => setDice('app')}>
                Кидає застосунок
              </button>
              <button className={dice === 'physical' ? s.on : ''} onClick={() => setDice('physical')}>
                Справжні кубики
              </button>
            </div>
          </details>

          <div className={s.nav}>
            <Button variant="ghost" onClick={() => setStep(0)}>
              Назад
            </Button>
            <Button disabled={kind === 'own' && !ownQuest.trim()} onClick={() => setStep(2)}>
              Далі
            </Button>
          </div>
        </section>
      )}

      {step === 2 && (
        <PartyStep
          slots={slots}
          setSlots={setSlots}
          solo={play === 'solo'}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
          canNext={filled.length === slots.length && slots.length > 0}
        />
      )}

      {step === 3 && world && (
        <section className={`${s.card} ${s.prologue}`}>
          <h2>Пролог</h2>
          <p className={s.muted}>
            {SEASON_NAMES[season]}. Ваш дім — {settlementName(world.settlements[0])}. За столом:{' '}
            {filled.map((x) => (x.kind === 'mouse' ? (useMice.getState().mice[x.id]?.name ?? '?') : x.kind === 'external' ? x.ext.name : '')).join(', ')}.
          </p>
          <blockquote className={s.letter}>{kind === 'own' && ownQuest.trim() ? ownQuest.trim() : questText(world)}</blockquote>
          {mode === 'oracle' ? (
            <PrologueRumour world={world} seed={seed} />
          ) : (
            <details className={s.advanced}>
              <summary>Увесь світ — лише для Майстра</summary>
              <WorldDetails world={world} />
            </details>
          )}
          <div className={s.nav}>
            <Button variant="ghost" onClick={() => setStep(2)}>
              Назад
            </Button>
            <Button onClick={start}>{mode === 'gm' ? 'До підготовки мапи' : 'Розгорнути мапу'}</Button>
          </div>
        </section>
      )}
    </div>
  );
}

/** Одна чутка в дорогу (к6 від зерна): з неї зручно почати перший хід. */
function prologueRumour(world: ReturnType<typeof generateWorld>, seed: string) {
  const n = roll(createRng(`${seed}/prologue`), world.rumours.length || 6);
  return world.rumours.find((r) => r.n === n) ?? world.rumours[0];
}

function PrologueRumour({ world, seed }: { world: ReturnType<typeof generateWorld>; seed: string }) {
  const r = prologueRumour(world, seed);
  if (!r) return null;
  const home = world.settlements[0];
  const where = tavernName(home) ? `У корчмі ${tavernName(home)} шепочуться` : `У поселенні ${settlementName(home)} шепочуться`;
  return (
    <p className={s.rumour}>
      {where}: «{rumourText(world, r)}» <span className={s.muted}>Чи правда це — дізнаєтеся в дорозі.</span>
    </p>
  );
}

/** Група: кількість мишенят 1–6, кожне місце заповнюється окремо; порядок місць — порядок ходу. */
function PartyStep({
  slots,
  setSlots,
  solo,
  onBack,
  onNext,
  canNext,
}: {
  slots: Slot[];
  setSlots: (fn: (s: Slot[]) => Slot[]) => void;
  solo: boolean;
  onBack: () => void;
  onNext: () => void;
  canNext: boolean;
}) {
  const mice = useMice((st) => st.mice);
  const used = new Set(slots.flatMap((x) => (x.kind === 'mouse' ? [x.id] : [])));
  const free = playersOf(mice).filter((m) => !m.fallen && !used.has(m.id));
  const put = (i: number, slot: Slot) => setSlots((ss) => ss.map((x, j) => (j === i ? slot : x)));
  const addMouse = (i: number, g: ReturnType<typeof generateMouse>) => put(i, { kind: 'mouse', id: useMice.getState().addGenerated(g) });
  const resize = (n: number) =>
    setSlots((ss) => (n > ss.length ? [...ss, ...Array.from({ length: n - ss.length }, () => EMPTY)] : ss.slice(0, n)));
  const move = (i: number, j: number) =>
    setSlots((ss) => {
      const out = [...ss];
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });

  return (
    <section className={s.card}>
      <h2>Група</h2>
      <div className={s.stepper}>
        <span>Мишенят за столом</span>
        <Button variant="ghost" disabled={slots.length <= 1} onClick={() => resize(slots.length - 1)} aria-label="Менше">
          −
        </Button>
        <strong>{slots.length}</strong>
        <Button variant="ghost" disabled={slots.length >= MAX_PARTY} onClick={() => resize(slots.length + 1)} aria-label="Більше">
          +
        </Button>
      </div>
      <p className={s.muted}>Порядок місць — порядок ходу. Найманці ходять одразу за своїм наймачем.</p>

      <ol className={s.slots}>
        {slots.map((slot, i) => (
          <li key={i} className={s.slot}>
            <span className={s.slotNo}>{i + 1}</span>
            <div className={s.slotBody}>
              {slot.kind === 'mouse' && mice[slot.id] ? (
                <div className={s.who}>
                  <Avatar mouse={mice[slot.id]} size={40} />
                  <span>
                    <strong>{mice[slot.id].name}</strong>
                    <br />
                    <span className={s.muted}>
                      {backgroundName(mice[slot.id].backgroundId)} · ПЗ {mice[slot.id].hp.current}/{mice[slot.id].hp.max}
                    </span>
                  </span>
                </div>
              ) : slot.kind === 'external' ? (
                <div className={s.who}>
                  <span>
                    <strong>{slot.ext.name}</strong>
                    <br />
                    <span className={s.muted}>
                      з іншого пристрою · ПЗ {slot.ext.hp.max} · МОТ {slot.ext.dex}
                    </span>
                  </span>
                </div>
              ) : (
                <EmptySlot free={free} onPick={(id) => put(i, { kind: 'mouse', id })} onGenerate={(g) => addMouse(i, g)} onExternal={(ext) => put(i, { kind: 'external', ext })} />
              )}
            </div>
            <div className={s.slotActions}>
              <Button variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Ходить раніше">
                ↑
              </Button>
              <Button variant="ghost" disabled={i === slots.length - 1} onClick={() => move(i, i + 1)} aria-label="Ходить пізніше">
                ↓
              </Button>
              {slot.kind !== 'empty' && (
                <Button variant="ghost" onClick={() => put(i, EMPTY)} aria-label="Звільнити місце">
                  ✕
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>

      {solo && slots.length === 1 && (
        <p className={s.note}>Соло-гра: у домашньому поселенні перший пошук найманців безкоштовний — знайдіть супутників. Або візьміть 2–3 мишенят.</p>
      )}
      <div className={s.nav}>
        <Button variant="ghost" onClick={onBack}>
          Назад
        </Button>
        <Button disabled={!canNext} onClick={onNext}>
          Далі: пролог
        </Button>
      </div>
    </section>
  );
}

/** Порожнє місце: з бібліотеки, прегенерований, випадковий або мишеня з іншого пристрою. */
function EmptySlot({
  free,
  onPick,
  onGenerate,
  onExternal,
}: {
  free: ReturnType<typeof playersOf>;
  onPick: (id: string) => void;
  onGenerate: (g: ReturnType<typeof generateMouse>) => void;
  onExternal: (e: ExternalMouse) => void;
}) {
  const [ext, setExt] = useState<{ name: string; hp: number; dex: number } | null>(null);
  if (ext) {
    return (
      <div className={s.row}>
        <input className={s.input} placeholder="Ім’я мишеняти" value={ext.name} onChange={(e) => setExt({ ...ext, name: e.target.value })} autoFocus />
        <label className={s.small}>
          ПЗ
          <input type="number" min={1} max={20} value={ext.hp} onChange={(e) => setExt({ ...ext, hp: Number(e.target.value) || 1 })} />
        </label>
        <label className={s.small}>
          МОТ
          <input type="number" min={2} max={12} value={ext.dex} onChange={(e) => setExt({ ...ext, dex: Number(e.target.value) || 2 })} />
        </label>
        <Button
          disabled={!ext.name.trim()}
          onClick={() => onExternal({ id: `ext-${crypto.randomUUID()}`, name: ext.name.trim(), hp: stat(ext.hp), dex: ext.dex })}
        >
          Додати
        </Button>
        <Button variant="ghost" onClick={() => setExt(null)}>
          Скасувати
        </Button>
      </div>
    );
  }
  return (
    <div className={s.row}>
      {free.length > 0 && (
        <select className={s.input} value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
          <option value="">З бібліотеки…</option>
          {free.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} — {backgroundName(m.backgroundId)}
            </option>
          ))}
        </select>
      )}
      <select className={s.input} value="" onChange={(e) => e.target.value && onGenerate(instantiatePregen(e.target.value))}>
        <option value="">Прегенерований герой…</option>
        {PREGENS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.role} — {p.spec.name}
          </option>
        ))}
      </select>
      <Button variant="magic" onClick={() => onGenerate(generateMouse(createRng(randomSeed())))}>
        Випадкове
      </Button>
      <Button variant="ghost" onClick={() => setExt({ name: '', hp: 4, dex: 10 })}>
        З іншого пристрою
      </Button>
    </div>
  );
}
