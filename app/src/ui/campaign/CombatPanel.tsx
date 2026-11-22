import { useState } from 'react';
import type { Campaign } from '../../core/campaign';
import { weaponOptions, type AttackMode } from '../../core/combat';
import { ENEMIES } from '../../core/initiative';
import { save } from '../../core/dice';
import { createRng, randomSeed } from '../../core/rng';
import { itemName } from '../../data/text';
import { CREATURES } from '../../data/world';
import { CREATURE_TEXT } from '../../data/uk/world';
import { creatureName } from '../../data/worldText';
import { haptic } from '../../platform';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { useMembers } from './members';
import { beginFight, endFight, enemiesTurn, fighterName, partyAttack, partyFighters, skipTurn } from './combatActions';
import s from './CombatPanel.module.css';

const MODES: { v: AttackMode; label: string }[] = [
  { v: 'normal', label: 'Звичайна' },
  { v: 'impaired', label: 'Ослаблена к4' },
  { v: 'enhanced', label: 'Посилена к12' },
];

/** Бій із ворогами (Правила, с. 10): хто ходить, чим б'є, кого, і що сталося. */
export function CombatPanel({ campaign, onEnd }: { campaign: Campaign; onEnd?: (lines: string[]) => void }) {
  const mice = useMice((st) => st.mice);
  const combat = campaign.combat!;
  const enemies = combat.enemies ?? [];
  const party = partyFighters(campaign, mice);
  const activeId = combat.order[combat.active];
  const me = party.find((p) => p.id === activeId);
  const mouse = me && mice[me.id];
  const weapons = mouse ? weaponOptions(mouse) : [];
  const [weapon, setWeapon] = useState(0);
  const [mode, setMode] = useState<AttackMode>('normal');
  const [manual, setManual] = useState('');
  const won = enemies.every((e) => e.state !== 'ok');
  const lost = party.length > 0 && party.every((p) => p.state !== 'ok');
  const w = weapons[Math.min(weapon, weapons.length - 1)];

  const attack = (targetId: string) => {
    haptic('press');
    if (me?.external) {
      const n = Number(manual);
      if (!n) return;
      partyAttack(campaign.id, me.id, targetId, null, 'normal', n);
      setManual('');
    } else partyAttack(campaign.id, activeId, targetId, w ?? null, mode);
    setWeapon(0);
    setMode('normal');
  };

  return (
    <section className={s.panel} aria-label="Бій">
      <header className={s.head}>
        <strong>{combat.title ?? 'Бій'}</strong>
        <span>Раунд {combat.round}</span>
      </header>

      <div className={s.enemies}>
        {enemies.map((e) => (
          <div key={e.id} className={`${s.enemy} ${e.state !== 'ok' ? s.out : ''}`}>
            <span className={s.ename}>{fighterName(e)}</span>
            <Bar label="ПЗ" cur={e.hp.current} max={e.hp.max} />
            <Bar label="СИЛ" cur={e.str.current} max={e.str.max} />
            <span className={s.state}>{{ ok: e.armour ? `захист ${e.armour}` : '', down: 'вибув', dead: 'загинув', fled: 'утік' }[e.state]}</span>
            {!won && me && e.state === 'ok' && (
              <Button variant="danger" onClick={() => attack(e.id)} disabled={me.external && !manual}>
                Атакувати
              </Button>
            )}
          </div>
        ))}
      </div>

      {!won && !lost && (
        <div className={s.turn}>
          {activeId === ENEMIES ? (
            <>
              <span>Хід ворогів.</span>
              <Button variant="danger" onClick={() => { haptic('warning'); enemiesTurn(campaign.id); }}>
                Вороги атакують
              </Button>
            </>
          ) : me ? (
            <>
              <span>
                Хід: <strong>{me.name}</strong> (ПЗ {me.hp.current}/{me.hp.max}, захист {me.armour})
              </span>
              {me.external ? (
                <input className={s.num} inputMode="numeric" placeholder="Шкода, яку кинув гравець" value={manual} onChange={(e) => setManual(e.target.value)} />
              ) : (
                <>
                  <select className={s.select} value={weapon} onChange={(e) => setWeapon(Number(e.target.value))}>
                    {weapons.map((o, i) => (
                      <option key={i} value={i}>
                        {o.dual ? 'Дві легкі зброї (дві к6, краща)' : o.uid ? `${itemName({ defId: mouse!.items.find((x) => x.uid === o.uid)!.defId, customName: mouse!.items.find((x) => x.uid === o.uid)!.customName })} — к${o.die}` : 'Голі лапи — к4 (ослаблена)'}
                      </option>
                    ))}
                  </select>
                  <div className={s.modes}>
                    {MODES.map((m) => (
                      <button key={m.v} className={mode === m.v ? s.on : ''} onClick={() => setMode(m.v)}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <span className={s.muted}>Оберіть ціль кнопкою «Атакувати» або:</span>
              <Button variant="ghost" onClick={() => skipTurn(campaign.id, me.name)}>
                Інша дія
              </Button>
            </>
          ) : null}
        </div>
      )}

      {(won || lost) && (
        <div className={s.turn}>
          <span>{won ? 'Перемога!' : 'Група вибула з бою. Хтось має їх урятувати — або вороги заберуть полонених.'}</span>
          <Button onClick={() => onEnd?.(endFight(campaign.id))}>Завершити бій і кинути на витрату</Button>
        </div>
      )}

      <ol className={s.lines} reversed>
        {[...(combat.lines ?? [])].reverse().map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ol>
    </section>
  );
}

function Bar({ label, cur, max }: { label: string; cur: number; max: number }) {
  return (
    <span className={s.bar} title={`${label} ${cur}/${max}`}>
      <span className={s.barLabel}>
        {label} {cur}/{max}
      </span>
      <span className={s.barFill} style={{ width: `${max ? (100 * cur) / max : 0}%` }} />
    </span>
  );
}

/** Початок бою (с. 10): хто проти вас, несподіванка або перевірки МОТ. */
export function CombatSetup({
  campaign,
  open,
  onClose,
  preset,
}: {
  campaign: Campaign;
  open: boolean;
  onClose: () => void;
  preset?: { creatureId: string; variant: number };
}) {
  const members = useMembers(campaign);
  const [creatureId, setCreatureId] = useState(preset?.creatureId ?? 'creature.rat');
  const [count, setCount] = useState<number | ''>('');
  const [checks, setChecks] = useState<Record<string, { roll?: number; success: boolean }>>({});
  const physical = campaign.settings.dice === 'physical';
  const foe = preset?.creatureId ?? creatureId;

  const rollChecks = () => {
    const rng = createRng(randomSeed());
    const out: typeof checks = {};
    for (const m of members) {
      if (m.local) {
        const r = save(rng, m.local.dex.current);
        out[m.id] = { roll: r.roll, success: r.success };
      } else out[m.id] = checks[m.id] ?? { success: false };
    }
    setChecks(out);
  };

  const begin = (surprise: boolean) => {
    beginFight(
      campaign.id,
      members.map((m) => m.id),
      { creatureId: foe, variant: preset?.variant ?? 1, count: count === '' ? undefined : count },
      surprise,
      Object.fromEntries(members.map((m) => [m.id, !!checks[m.id]?.success])),
    );
    setChecks({});
    haptic('warning');
    onClose();
  };

  return (
    <Sheet open={open} title="Початок бою" onClose={onClose}>
      <div className={s.setup}>
        {preset ? (
          <p>
            Проти вас: <strong>{creatureName(preset.creatureId, preset.variant)}</strong>
          </p>
        ) : (
          <label className={s.field}>
            Хто проти вас
            <select className={s.select} value={creatureId} onChange={(e) => setCreatureId(e.target.value)}>
              {CREATURES.map((c) => (
                <option key={c.id} value={c.id}>
                  {CREATURE_TEXT[c.id]?.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={s.field}>
          Скільки (порожньо — кинути за бестіарієм)
          <input className={s.num} type="number" min={1} max={12} value={count} onChange={(e) => setCount(e.target.value ? Number(e.target.value) : '')} />
        </label>
        <p className={s.muted}>Якщо мишенята атакують ворогів, які нічого не підозрюють, — вони ходять першими. Інакше кожне робить перевірку МОТ.</p>
        <div className={s.row}>
          <Button onClick={() => begin(true)}>Заскочили зненацька</Button>
          {!physical && (
            <Button variant="ghost" onClick={rollChecks}>
              Кинути перевірки МОТ
            </Button>
          )}
        </div>
        <ul className={s.checks}>
          {members.map((m) => (
            <li key={m.id}>
              <span>
                {m.name} (МОТ {m.dex}){checks[m.id]?.roll !== undefined && ` — к20 = ${checks[m.id].roll}`}
              </span>
              <span className={s.toggle}>
                <button className={checks[m.id]?.success ? s.ok : ''} onClick={() => setChecks({ ...checks, [m.id]: { ...checks[m.id], success: true } })}>
                  успіх
                </button>
                <button className={checks[m.id] && !checks[m.id].success ? s.fail : ''} onClick={() => setChecks({ ...checks, [m.id]: { ...checks[m.id], success: false } })}>
                  невдача
                </button>
              </span>
            </li>
          ))}
        </ul>
        <Button variant="danger" onClick={() => begin(false)}>
          Почати бій
        </Button>
      </div>
    </Sheet>
  );
}
