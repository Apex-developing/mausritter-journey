import { useState } from 'react';
import { generateHireling } from '../../core/character';
import type { Mouse } from '../../core/model';
import { setStat, type StatKey } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import { HIRELINGS } from '../../data/character';
import { hirelingName, kinText } from '../../data/text';
import { haptic } from '../../platform';
import { hirelingsOf, useMice } from '../../state/mice';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { InventoryGrid } from '../inventory/InventoryGrid';
import s from './HirelingsPanel.module.css';

const STATS: { key: StatKey; label: string }[] = [
  { key: 'hp', label: 'ПЗ' },
  { key: 'str', label: 'СИЛ' },
  { key: 'dex', label: 'МОТ' },
  { key: 'wil', label: 'ВОЛ' },
];

/** Вкладка «Найманці» (SPEC 6.3; Правила, с. 14). */
export function HirelingsPanel({ employer }: { employer: Mouse }) {
  const mice = useMice((st) => st.mice);
  const list = hirelingsOf(mice, employer.id);
  const [hireOpen, setHireOpen] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <div className={s.panel}>
      <p className={s.rules}>
        Найманці мають 6 слотів: два для лап, два для тіла, два запакованих. У стресовій ситуації, без платні чи їжі,
        або коли просять про небезпечніше, ніж домовлялись, — перевірка ВОЛ, інакше тікають.
      </p>

      {list.map((h) => (
        <HirelingCard key={h.id} h={h} confirming={confirm === h.id} onConfirm={setConfirm} />
      ))}
      {list.length === 0 && <p className={s.empty}>Найманців ще немає.</p>}

      <Button onClick={() => setHireOpen(true)}>Найняти</Button>

      <Sheet open={hireOpen} title="Кого найняти" onClose={() => setHireOpen(false)}>
        <p className={s.note}>
          У поселенні: день розпитувань, перевірка ВОЛ або 20 зерняток, потім кидок «Кількості». Тут — одразу додаємо
          найманця до листа.
        </p>
        <div className={s.types}>
          {HIRELINGS.filter((t) => t.wage > 0).map((t) => (
            <button
              key={t.id}
              className={s.type}
              onClick={() => {
                const h = generateHireling(createRng(randomSeed()), t.id, employer.id);
                useMice.getState().addMouse(h);
                haptic('success');
                setHireOpen(false);
              }}
            >
              <span className={s.typeName}>{hirelingName(t.id)}</span>
              <span className={s.typeSub}>
                {t.wage} з/день · кількість {t.count}
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function HirelingCard({ h, confirming, onConfirm }: { h: Mouse; confirming: boolean; onConfirm: (id: string | null) => void }) {
  const mutate = useMice((st) => st.mutate);
  return (
    <section className={s.card}>
      <header className={s.head}>
        <Avatar mouse={h} size={44} />
        <div className={s.id}>
          <input
            className={s.name}
            defaultValue={h.name}
            aria-label="Ім'я найманця"
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== h.name) mutate(h.id, (m) => ({ ...m, name }));
            }}
          />
          <span className={s.sub}>
            {h.kinId ? `${kinText(h.kinId).name} · ` : ''}
            {hirelingName(h.hirelingType)}
            {h.wagePerDay ? ` · ${h.wagePerDay} з/день` : ' · вірний, без платні'}
            {h.attack && ` · атака ${h.attack}`}
          </span>
        </div>
        {!confirming ? (
          <Button variant="ghost" onClick={() => onConfirm(h.id)}>
            Звільнити
          </Button>
        ) : (
          <Button
            variant="danger"
            onClick={() => {
              void useMice.getState().remove(h.id);
              onConfirm(null);
            }}
          >
            Так, звільнити
          </Button>
        )}
      </header>
      <div className={s.stats}>
        {STATS.map(({ key, label }) => (
          <div key={key} className={s.stat}>
            <span className={s.statLabel}>{label}</span>
            <button aria-label={`${label} −1`} onClick={() => mutate(h.id, (m) => setStat(m, key, 'current', m[key].current - 1))}>
              −
            </button>
            <span className={h[key].current < h[key].max ? s.hurt : ''}>
              {h[key].current}/{h[key].max}
            </span>
            <button aria-label={`${label} +1`} onClick={() => mutate(h.id, (m) => setStat(m, key, 'current', m[key].current + 1))}>
              +
            </button>
          </div>
        ))}
      </div>
      <InventoryGrid mouse={h} />
    </section>
  );
}
