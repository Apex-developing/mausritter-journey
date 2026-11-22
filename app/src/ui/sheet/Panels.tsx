import { useState } from 'react';
import {
  bankFee,
  canLevelUp,
  depositPips,
  levelUp,
  withdrawItem,
  withdrawPips,
  xpForLevel,
  type LevelUpReport,
} from '../../core/advance';
import { save } from '../../core/dice';
import { isEquipped } from '../../core/inventory';
import type { ItemInstance, Mouse } from '../../core/model';
import { addItem, gridOf } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import { castSpell, rollCombatWear, type CastResult, type CombatWearRoll } from '../../core/usage';
import { getItem } from '../../data/items';
import { itemName, itemText } from '../../data/text';
import { haptic } from '../../platform';
import { useMice } from '../../state/mice';
import { placeable } from '../../core/character';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import s from './Panels.module.css';

const freshRng = () => createRng(randomSeed());
const STAT_LABEL = { str: 'СИЛ', dex: 'МОТ', wil: 'ВОЛ' } as const;

/* ── Бій завершено (с. 8) ─────────────────────────────────────────── */

export function CombatEndSheet({ mouse, open, onClose }: { mouse: Mouse; open: boolean; onClose: () => void }) {
  const mutate = useMice((st) => st.mutate);
  const grid = gridOf(mouse);
  const candidates = mouse.items.filter((i) => {
    const r = getItem(i.defId).usageRule;
    return r === 'afterCombat' || r === 'alwaysAfterCombat';
  });
  // За замовчуванням позначені предмети в лапах і на тілі — ними найімовірніше билися.
  const [used, setUsed] = useState<Set<string> | null>(null);
  const chosen = used ?? new Set(candidates.filter((i) => isEquipped(grid, placeable(i))).map((i) => i.uid));
  const [rolls, setRolls] = useState<(CombatWearRoll & { name: string })[] | null>(null);

  const close = () => {
    setUsed(null);
    setRolls(null);
    onClose();
  };

  const roll = () => {
    const list = candidates.filter((i) => chosen.has(i.uid)).map((item) => ({ item, def: getItem(item.defId) }));
    const res = rollCombatWear(freshRng(), list);
    mutate(mouse.id, (m) => {
      let items = m.items;
      for (const r of res) {
        items = r.result.item ? items.map((i) => (i.uid === r.uid ? r.result.item! : i)) : items.filter((i) => i.uid !== r.uid);
      }
      return { ...m, items };
    });
    haptic('press');
    setRolls(res.map((r) => ({ ...r, name: itemName(list.find((x) => x.item.uid === r.uid)!.item) })));
  };

  return (
    <Sheet open={open} title="Бій завершено" onClose={close}>
      {!rolls ? (
        <>
          <p className={s.note}>Позначте, чим користувались у бою. За кожен предмет — к6, на 4–6 позначка витрати.</p>
          <div className={s.checks}>
            {candidates.map((i) => (
              <label key={i.uid} className={s.check}>
                <input
                  type="checkbox"
                  checked={chosen.has(i.uid)}
                  onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.target.checked) next.add(i.uid);
                    else next.delete(i.uid);
                    setUsed(next);
                  }}
                />
                {itemName(i)}
              </label>
            ))}
            {candidates.length === 0 && <p>Немає зброї, обладунків чи снарядів.</p>}
          </div>
          <Button onClick={roll} disabled={chosen.size === 0}>
            Кинути на витрату
          </Button>
        </>
      ) : (
        <>
          <ul className={s.results}>
            {rolls.map((r) => (
              <li key={r.uid}>
                <strong>{r.name}</strong>: {r.roll === null ? 'завжди' : `к6 = ${r.roll}`} —{' '}
                {r.result.destroyed ? 'знищено' : r.result.depleted ? 'вичерпано' : r.marked ? 'позначка' : 'ціле'}
              </li>
            ))}
          </ul>
          <Button onClick={close}>Готово</Button>
        </>
      )}
    </Sheet>
  );
}

/* ── Банк (с. 8) ─────────────────────────────────────────────────── */

export function BankSheet({ mouse, open, onClose }: { mouse: Mouse; open: boolean; onClose: () => void }) {
  const mutate = useMice((st) => st.mutate);
  const [amount, setAmount] = useState(0);
  return (
    <Sheet open={open} title="Банк" onClose={onClose}>
      <p className={s.note}>
        У гаманці {mouse.pips} з · у банку {mouse.bank.pips} з. Вилучення коштує 1 % вартості.
      </p>
      <div className={s.row}>
        <input
          className={s.num}
          type="number"
          inputMode="numeric"
          min={0}
          value={amount || ''}
          placeholder="Скільки"
          onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
        />
        <Button variant="ghost" disabled={!depositPips(mouse, amount)} onClick={() => mutate(mouse.id, (m) => depositPips(m, amount))}>
          Покласти
        </Button>
        <Button variant="ghost" disabled={!withdrawPips(mouse, amount)} onClick={() => mutate(mouse.id, (m) => withdrawPips(m, amount))}>
          Забрати (−{bankFee(amount)} з)
        </Button>
      </div>
      <h3 className={s.h3}>Предмети в банку</h3>
      {mouse.bank.items.length === 0 && <p className={s.note}>Порожньо. Предмет можна здати з його меню на листі.</p>}
      <ul className={s.results}>
        {mouse.bank.items.map((i) => (
          <li key={i.uid} className={s.bankItem}>
            {itemName(i)}
            <Button
              variant="ghost"
              disabled={!withdrawItem(mouse, i.uid)}
              onClick={() => mutate(mouse.id, (m) => withdrawItem(m, i.uid))}
            >
              Забрати (−{bankFee(getItem(i.defId).cost ?? 0)} з)
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/* ── Новий рівень (с. 11) ─────────────────────────────────────────── */

export function LevelUpSheet({ mouse, open, onClose }: { mouse: Mouse; open: boolean; onClose: () => void }) {
  const mutate = useMice((st) => st.mutate);
  const [report, setReport] = useState<LevelUpReport | null>(null);
  const close = () => {
    setReport(null);
    onClose();
  };
  return (
    <Sheet open={open} title={report ? `Рівень ${mouse.level}!` : `Рівень ${mouse.level + 1}`} onClose={close}>
      {!report ? (
        <>
          <p className={s.note}>
            ПД: {mouse.xp} з {xpForLevel(mouse.level + 1)}. Кидаємо к20 за кожен атрибут (більше за поточний — +1) і
            кістки захисту нового рівня.
          </p>
          <Button
            disabled={!canLevelUp(mouse)}
            onClick={() => {
              let rep: LevelUpReport | null = null;
              mutate(mouse.id, (m) => {
                const r = levelUp(freshRng(), m);
                rep = r.report;
                return r.mouse;
              });
              haptic('success');
              setReport(rep);
            }}
          >
            Кинути кістки
          </Button>
        </>
      ) : (
        <>
          <ul className={s.results}>
            {report.attrRolls.map((r) => (
              <li key={r.key}>
                {STAT_LABEL[r.key]}: к20 = {r.roll} — {r.raised ? '+1' : 'без змін'}
              </li>
            ))}
            <li>
              ПЗ: кістки = {report.hpRoll}, було {report.hpBefore}, стало {report.hpAfter}
            </li>
          </ul>
          <Button onClick={close}>Чудово</Button>
        </>
      )}
    </Sheet>
  );
}

/* ── Накладання закляття (с. 12) ──────────────────────────────────── */

export function CastSheet({ mouse, spell, onClose }: { mouse: Mouse; spell: ItemInstance | null; onClose: () => void }) {
  const mutate = useMice((st) => st.mutate);
  const [result, setResult] = useState<CastResult | null>(null);
  const [check, setCheck] = useState<{ roll: number; success: boolean } | null>(null);
  const def = spell && getItem(spell.defId);
  const free = def && spell ? def.usageMax - spell.usageMarked : 0;
  const close = () => {
    setResult(null);
    setCheck(null);
    onClose();
  };

  const cast = (power: number) => {
    if (!spell || !def) return;
    const res = castSpell(freshRng(), spell, def, power);
    mutate(mouse.id, (m) => ({
      ...m,
      items: m.items.map((i) => (i.uid === spell.uid ? res.result.item! : i)),
      wil: { ...m.wil, current: Math.max(0, m.wil.current - res.willDamage) },
    }));
    haptic(res.sixes ? 'warning' : 'press');
    setResult(res);
  };

  const willCheck = () => {
    const wil = useMice.getState().mice[mouse.id].wil.current;
    const r = save(freshRng(), wil);
    setCheck(r);
    if (!r.success) mutate(mouse.id, (m) => addItem(m, 'condition.drained', crypto.randomUUID()));
    haptic(r.success ? 'success' : 'error');
  };

  return (
    <Sheet open={!!spell} title={spell ? itemName(spell) : ''} onClose={close}>
      {spell && def && !result && (
        <>
          <p className={s.note}>{itemText(spell.defId).desc}</p>
          <p className={s.note}>Виберіть Могутність — скільки к6 вкласти (до вільних крапок).</p>
          <div className={s.row}>
            {[1, 2, 3].map((p) => (
              <Button key={p} variant="magic" disabled={p > free} onClick={() => cast(p)}>
                {p} к6
              </Button>
            ))}
          </div>
        </>
      )}
      {result && (
        <>
          <p className={s.dice}>
            {result.dice.map((d, i) => (
              <span key={i} className={d === 6 ? s.six : d >= 4 ? s.mark : ''}>
                {d}
              </span>
            ))}
          </p>
          <p>
            <strong>[КІСТКИ] = {result.dice.length}</strong>, <strong>[СУМА] = {result.sum}</strong>. Позначок витрати:{' '}
            {result.marks}.{result.result.depleted && ' Руна вичерпана.'}
          </p>
          {result.sixes > 0 && (
            <>
              <p className={s.danger}>
                Невдале чаклування: {result.sixes} × шістка — {result.willDamage} шкоди по ВОЛ. Тепер перевірка ВОЛ, у разі
                невдачі — стан Спустошений.
              </p>
              {!check ? (
                <Button variant="danger" onClick={willCheck}>
                  Перевірка ВОЛ
                </Button>
              ) : (
                <p>
                  к20 = {check.roll}: {check.success ? 'успіх' : 'невдача, отримано стан Спустошений'}
                </p>
              )}
            </>
          )}
          <Button onClick={close} disabled={result.sixes > 0 && !check}>
            Готово
          </Button>
        </>
      )}
    </Sheet>
  );
}
