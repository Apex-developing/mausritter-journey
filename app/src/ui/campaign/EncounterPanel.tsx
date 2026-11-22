import { useState } from 'react';
import { log, type Campaign } from '../../core/campaign';
import { save } from '../../core/dice';
import { giftRoll, offerRoll, reactionRoll, tradeStock } from '../../core/encounter';
import { addItem } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import { getItem } from '../../data/items';
import { itemText } from '../../data/text';
import { creatureById } from '../../data/world';
import { CREATURE_TEXT } from '../../data/uk/world';
import { creatureName, wt } from '../../data/worldText';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { applyGrants, localPlayers } from './grants';
import s from './EncounterPanel.module.css';

export interface EncounterState {
  creatureId: string;
  variant: number;
  activityId?: string;
  source: string;
  /** Почати з відомої реакції (мешканець, що охоче говорить, — 4). */
  level?: number;
}

const REACTION_HINT = [
  '',
  'Ворожі — нападають. Чим мишенята їх розлютили?',
  'Недружні — погрожують чи вимагають. Як їх заспокоїти?',
  'Невпевнені — вагаються. Що може їх задобрити?',
  'Балакучі — готові говорити. Що вони можуть запропонувати?',
  'Чуйні — прихильні. Як вони можуть допомогти мишенятам?',
];

/** Зустріч для гри без Майстра: реакція (с. 21) і що з неї випливає (SPEC 6.8). */
export function EncounterPanel({
  campaign,
  encounter,
  onClose,
  onFight,
}: {
  campaign: Campaign;
  encounter: EncounterState | null;
  onClose: () => void;
  onFight: (e: EncounterState) => void;
}) {
  const mice = useMice((st) => st.mice);
  const players = localPlayers(campaign, mice);
  const [whoId, setWhoId] = useState<string>('');
  const who = mice[whoId] ?? players[0];
  const [level, setLevel] = useState<number | null>(encounter?.level ?? null);
  const [lines, setLines] = useState<string[]>([]);
  const [stock, setStock] = useState<string[] | null>(null);
  const [done, setDone] = useState(false);

  const reset = () => {
    setLevel(null);
    setLines([]);
    setStock(null);
    setDone(false);
    onClose();
  };
  if (!encounter) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const c = creatureById.get(encounter.creatureId);
  const say = (t: string[]) => setLines((l) => [...l, ...t]);
  const rng = () => createRng(randomSeed());
  const logIt = (t: string) => useCampaigns.getState().mutate(campaign.id, (x) => log(x, t, 'fight'));

  const react = () => {
    const r = reactionRoll(rng());
    setLevel(r.level);
    say([`Реакція 2к6 = ${r.roll}: ${REACTION_HINT[r.level]}`]);
    logIt(`Зустріч: ${creatureName(encounter.creatureId, encounter.variant)} — реакція ${wt(`reaction.${r.level}`).toLowerCase()} (2к6 = ${r.roll}).`);
    haptic(r.level === 1 ? 'warning' : 'tap');
  };

  const talk = () => {
    if (!who) return;
    const r = save(rng(), who.wil.current);
    const next = r.success ? 4 : 2;
    setLevel(next);
    say([`${who.name}: перевірка ВОЛ к20 = ${r.roll} — ${r.success ? 'вдалося розговорити' : 'лише розсердили'}. ${REACTION_HINT[next]}`]);
  };

  const evade = () => {
    if (!who) return;
    const r = save(rng(), who.dex.current);
    say([`${who.name}: перевірка МОТ к20 = ${r.roll} — ${r.success ? 'вдалося непомітно відійти.' : 'не вдалося: доведеться битися!'}`]);
    if (r.success) setDone(true);
    else setLevel(1);
  };

  const offer = () => {
    const o = offerRoll(rng());
    if (o.kind === 'trade') {
      setStock(tradeStock(rng()));
      say([`к6 = ${o.n}: пропонують обмін.`]);
    } else if (who) {
      say([`к6 = ${o.n}:`, ...applyGrants(campaign.id, who.id, [{ kind: o.kind }], 'Зустріч')]);
      setDone(true);
    }
  };

  const gift = () => {
    if (!who) return;
    const g = giftRoll(rng());
    say([`Дар (к6 = ${g.n}):`, ...applyGrants(campaign.id, who.id, g.grants, `Дар від ${CREATURE_TEXT[encounter.creatureId]?.name}`)]);
    setDone(true);
    haptic('success');
  };

  const buy = (defId: string) => {
    if (!who) return;
    const cost = getItem(defId).cost ?? 0;
    if (who.pips < cost) return say([`Не вистачає зерняток: треба ${cost}.`]);
    useMice.getState().mutate(who.id, (m) => ({ ...addItem(m, defId, crypto.randomUUID()), pips: m.pips - cost }));
    say([`${who.name} купує ${itemText(defId).name} за ${cost} з.`]);
    logIt(`Обмін у дорозі: ${who.name} купує ${itemText(defId).name} за ${cost} з.`);
    setStock((st) => st?.filter((x) => x !== defId) ?? null);
  };

  return (
    <Sheet open title={creatureName(encounter.creatureId, encounter.variant)} onClose={reset}>
      <div className={s.body}>
        <p className={s.muted}>
          {encounter.source}
          {encounter.activityId && ` · зараз ${wt(encounter.activityId)}`}
        </p>
        {c && (
          <p className={s.stats}>
            {c.hp} ПЗ, СИЛ {c.str}, МОТ {c.dex}, ВОЛ {c.wil}
            {c.armour ? `, Захист ${c.armour}` : ''} · {c.attack} · у зустрічі: {c.appearing}
            <br />
            <span className={s.muted}>{CREATURE_TEXT[encounter.creatureId]?.wants}</span>
          </p>
        )}

        {players.length > 1 && (
          <label className={s.who}>
            Хто діє:
            <select value={who?.id} onChange={(e) => setWhoId(e.target.value)}>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <ul className={s.lines}>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>

        {stock && (
          <div className={s.stock}>
            {stock.map((d) => (
              <Button key={d} variant="ghost" onClick={() => buy(d)}>
                {itemText(d).name} — {getItem(d).cost} з
              </Button>
            ))}
          </div>
        )}

        {!done && (
          <div className={s.row}>
            {level === null && <Button onClick={react}>Реакція (2к6)</Button>}
            {level === 3 && <Button onClick={talk}>Поговорити (ВОЛ)</Button>}
            {level === 4 && !stock && <Button onClick={offer}>Що пропонують? (к6)</Button>}
            {level === 5 && <Button onClick={gift}>Що дарують? (к6)</Button>}
            {level !== 1 && level !== 5 && (
              <Button variant="ghost" onClick={evade}>
                Уникнути (МОТ)
              </Button>
            )}
            {level !== null && level >= 3 && (
              <Button variant="ghost" onClick={() => setDone(true)}>
                Розійтися
              </Button>
            )}
            <Button variant="danger" onClick={() => { onFight(encounter); reset(); }}>
              Бій
            </Button>
          </div>
        )}
        {done && <Button onClick={reset}>Готово</Button>}
        {!players.length && <p className={s.muted}>Щоб отримувати знахідки, додайте в пригоду мишенят із цього пристрою.</p>}
      </div>
    </Sheet>
  );
}
