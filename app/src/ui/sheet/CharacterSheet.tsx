import { useState } from 'react';
import type { Mouse } from '../../core/model';
import { canLevelUp, gritFor, purseOverflows, purseSlots, swapAttributes, xpForLevel } from '../../core/advance';
import { isEncumbered, removeItem, setStat, type StatKey } from '../../core/mouseOps';
import { backgroundName, birthsign, coatName, detailName, itemName, itemText, kinText } from '../../data/text';
import { haptic } from '../../platform';
import { hirelingsOf, useMice } from '../../state/mice';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { InventoryGrid } from '../inventory/InventoryGrid';
import { exportMouse } from '../library/fileIO';
import { shareMouseLink } from '../library/share';
import { useToast } from '../Toast';
import { HirelingsPanel } from './HirelingsPanel';
import { BankSheet, CastSheet, CombatEndSheet, LevelUpSheet } from './Panels';
import s from './CharacterSheet.module.css';

const STATS: { key: StatKey; label: string; full: string }[] = [
  { key: 'str', label: 'СИЛ', full: 'Сила' },
  { key: 'dex', label: 'МОТ', full: 'Моторність' },
  { key: 'wil', label: 'ВОЛ', full: 'Воля' },
  { key: 'hp', label: 'ПЗ', full: 'Пункти Захисту' },
];

/** Лист персонажа (SPEC 6.2): розкладка паперового аркуша. */
export function CharacterSheet({ mouse, onDeleted }: { mouse: Mouse; onDeleted: () => void }) {
  const mutate = useMice((st) => st.mutate);
  const undo = useMice((st) => st.undo);
  const canUndo = useMice((st) => (st.past[mouse.id]?.length ?? 0) > 0);
  const allMice = useMice((st) => st.mice);
  const hirelings = hirelingsOf(allMice, mouse.id);

  const [editStat, setEditStat] = useState<StatKey | null>(null);
  const [more, setMore] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [view, setView] = useState<'sheet' | 'hirelings'>('sheet');
  const [panel, setPanel] = useState<'combat' | 'bank' | 'level' | null>(null);
  const [casting, setCasting] = useState<string | null>(null);
  const [gritMenu, setGritMenu] = useState<string | null>(null);
  const toast = useToast();
  const gritCap = gritFor(mouse.level);
  const encumbered = isEncumbered(mouse) || purseOverflows(mouse);
  const fresh = mouse.level === 1 && mouse.xp === 0;
  const gritItem = mouse.items.find((i) => i.uid === gritMenu);

  const sign = birthsign(mouse.birthsignId);
  const look = [coatName(mouse.coatId, mouse.patternId), detailName(mouse.detailId)].filter(Boolean).join(' · ');
  const editing = editStat && STATS.find((x) => x.key === editStat)!;

  const bump = (key: StatKey, part: 'current' | 'max', d: number) => {
    haptic('tap');
    mutate(mouse.id, (m) => setStat(m, key, part, m[key][part] + d));
  };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <Avatar mouse={mouse} size={72} />
        <div className={s.identity}>
          <input
            className={s.name}
            defaultValue={mouse.name}
            key={mouse.id + mouse.name}
            aria-label="Ім'я"
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== mouse.name) mutate(mouse.id, (m) => ({ ...m, name }));
            }}
          />
          <p className={s.sub}>
            {kinText(mouse.kinId).name} · {backgroundName(mouse.backgroundId)}
            {sign && ` · ${sign.name} (${sign.traits})`}
          </p>
          {look && <p className={s.sub}>{look}</p>}
          <p className={s.kin}>{kinText(mouse.kinId).feature}</p>
        </div>
        <div className={s.headActions}>
          <Button variant="ghost" disabled={!canUndo} onClick={() => undo(mouse.id)} aria-label="Скасувати">
            ↶ Скасувати
          </Button>
          <Button variant="ghost" onClick={() => setMore(true)} aria-label="Ще">
            ⋯
          </Button>
        </div>
      </header>

      <div className={s.viewTabs} role="tablist">
        <button role="tab" aria-selected={view === 'sheet'} className={view === 'sheet' ? s.viewOn : ''} onClick={() => setView('sheet')}>
          Лист
        </button>
        <button role="tab" aria-selected={view === 'hirelings'} className={view === 'hirelings' ? s.viewOn : ''} onClick={() => setView('hirelings')}>
          Найманці{hirelings.length ? ` (${hirelings.length})` : ''}
        </button>
      </div>

      {view === 'hirelings' ? (
        <HirelingsPanel employer={mouse} />
      ) : (
      <div className={s.body}>
        <section className={s.stats} aria-label="Атрибути">
          {STATS.map(({ key, label }) => {
            const st = mouse[key];
            return (
              <div key={key} className={`${s.stat} ${st.current < st.max ? s.hurt : ''}`}>
                <button className={s.statMain} onClick={() => setEditStat(key)} aria-label={`${label}: змінити`}>
                  <span className={s.statLabel}>{label}</span>
                  <span className={s.statValue}>{st.current}</span>
                  <span className={s.statMax}>з {st.max}</span>
                </button>
                <div className={s.stepper}>
                  <button onClick={() => bump(key, 'current', -1)} aria-label={`${label} −1`}>−</button>
                  <button onClick={() => bump(key, 'current', +1)} aria-label={`${label} +1`}>+</button>
                </div>
              </div>
            );
          })}

          <div className={s.small}>
            <label>
              <span>Зернятка</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={mouse.pips}
                onChange={(e) => mutate(mouse.id, (m) => ({ ...m, pips: Math.max(0, Number(e.target.value) || 0) }))}
              />
            </label>
            <label>
              <span>Рівень</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={mouse.level}
                onChange={(e) => mutate(mouse.id, (m) => ({ ...m, level: Math.max(1, Number(e.target.value) || 1) }))}
              />
            </label>
            <label>
              <span>ПД</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={mouse.xp}
                onChange={(e) => mutate(mouse.id, (m) => ({ ...m, xp: Math.max(0, Number(e.target.value) || 0) }))}
              />
            </label>
          </div>

          {encumbered && (
            <p className={s.warn}>Перевантажене: не може бігти, усі перевірки з Перешкодою</p>
          )}
          {purseSlots(mouse.pips) > 0 && (
            <p className={s.hint}>Гаманець займає {purseSlots(mouse.pips)} сл. (понад 250 з у кишенях)</p>
          )}
          <p className={s.hint}>
            До рівня {mouse.level + 1}: {Math.max(0, xpForLevel(mouse.level + 1) - mouse.xp)} ПД
          </p>

          {gritCap > 0 && (
            <div className={s.grit} aria-label="Витримка">
              <span className={s.gritLabel}>Витримка</span>
              {Array.from({ length: gritCap }, (_, i) => {
                const uid = mouse.grit[i];
                const it = uid && mouse.items.find((x) => x.uid === uid);
                return it ? (
                  <button key={i} className={s.gritSlot} onClick={() => setGritMenu(uid)}>
                    {itemName(it)}
                  </button>
                ) : (
                  <span key={i} className={`${s.gritSlot} ${s.gritEmpty}`}>
                    вільно
                  </span>
                );
              })}
            </div>
          )}

          <div className={s.actions}>
            <Button variant="ghost" onClick={() => setPanel('combat')}>
              Бій завершено
            </Button>
            <Button variant="ghost" onClick={() => setPanel('bank')}>
              Банк{mouse.bank.pips || mouse.bank.items.length ? ` · ${mouse.bank.pips} з` : ''}
            </Button>
            {canLevelUp(mouse) && <Button onClick={() => setPanel('level')}>Новий рівень!</Button>}
          </div>
        </section>

        <section className={s.inventory} aria-label="Інвентар">
          <InventoryGrid mouse={mouse} onCast={setCasting} />
        </section>
      </div>
      )}

      <CombatEndSheet mouse={mouse} open={panel === 'combat'} onClose={() => setPanel(null)} />
      <BankSheet mouse={mouse} open={panel === 'bank'} onClose={() => setPanel(null)} />
      <LevelUpSheet mouse={mouse} open={panel === 'level'} onClose={() => setPanel(null)} />
      <CastSheet mouse={mouse} spell={mouse.items.find((i) => i.uid === casting) ?? null} onClose={() => setCasting(null)} />

      <Sheet open={!!gritItem} title={gritItem ? itemName(gritItem) : ''} onClose={() => setGritMenu(null)}>
        {gritItem && (
          <div className={s.editor}>
            <p style={{ margin: 0 }}>
              Стан у витримці не діє, але лишається, доки його не знімуть. Зняття: {itemText(gritItem.defId).clear ?? '—'}
            </p>
            <Button
              variant="danger"
              onClick={() => {
                mutate(mouse.id, (m) => removeItem(m, gritItem.uid));
                setGritMenu(null);
              }}
            >
              Зняти стан
            </Button>
          </div>
        )}
      </Sheet>
      {toast.node}

      <Sheet open={!!editing} title={editing?.full} onClose={() => setEditStat(null)}>
        {editing && (
          <div className={s.editor}>
            {(['current', 'max'] as const).map((part) => (
              <div key={part} className={s.editorRow}>
                <span>{part === 'current' ? 'Поточне' : 'Максимум'}</span>
                <Button variant="ghost" onClick={() => bump(editing.key, part, -1)}>−</Button>
                <strong>{mouse[editing.key][part]}</strong>
                <Button variant="ghost" onClick={() => bump(editing.key, part, +1)}>+</Button>
              </div>
            ))}
            <Button onClick={() => mutate(mouse.id, (m) => setStat(m, editing.key, 'current', m[editing.key].max))}>
              Відновити повністю
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={more} title="Мишеня" onClose={() => setMore(false)}>
        <div className={s.editor}>
          <Button
            variant="ghost"
            onClick={async () => {
              const r = await shareMouseLink(mouse, hirelings);
              setMore(false);
              toast.show(r === 'copied' ? 'Посилання скопійовано' : r === 'shared' ? 'Надіслано' : 'Не вдалося поділитися');
            }}
          >
            Поділитися посиланням
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              void exportMouse(mouse, hirelings);
              setMore(false);
            }}
          >
            Зберегти у файл
          </Button>
          {fresh && (
            <div className={s.swap}>
              <span>Поміняти атрибути місцями (лише при створенні):</span>
              {(
                [
                  ['str', 'dex', 'СИЛ ↔ МОТ'],
                  ['str', 'wil', 'СИЛ ↔ ВОЛ'],
                  ['dex', 'wil', 'МОТ ↔ ВОЛ'],
                ] as const
              ).map(([a, b, label]) => (
                <Button key={label} variant="ghost" onClick={() => mutate(mouse.id, (m) => swapAttributes(m, a, b))}>
                  {label}
                </Button>
              ))}
            </div>
          )}
          {!confirmDelete ? (
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              Видалити мишеня…
            </Button>
          ) : (
            <Button
              variant="danger"
              onClick={() => {
                void useMice.getState().remove(mouse.id);
                setMore(false);
                setConfirmDelete(false);
                onDeleted();
              }}
            >
              Так, видалити {mouse.name} назавжди
            </Button>
          )}
        </div>
      </Sheet>
    </div>
  );
}
