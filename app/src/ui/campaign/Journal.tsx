import { useEffect, useRef, useState } from 'react';
import type { Campaign } from '../../core/campaign';
import { Sheet } from '../Sheet';
import { WATCH_NAMES } from './clockText';
import { FILTERS, journalDays, type JournalFilter } from './journalLog';
import s from './Journal.module.css';

/**
 * Журнал-оповідь: від першого дня до сьогодні, з розділювачами днів і вартами.
 * Відкривається в кінці — як листування, де найсвіжіше внизу; фільтри — над стрічкою.
 */
export function JournalSheet({ campaign, open, onClose }: { campaign: Campaign; open: boolean; onClose: () => void }) {
  const [filter, setFilter] = useState<JournalFilter>('all');
  const endRef = useRef<HTMLDivElement>(null);
  const days = journalDays(campaign.log, { filter, gm: campaign.gmView });

  // Прокрутити до найсвіжішого при відкритті й зміні фільтра (після того, як панель виїхала).
  useEffect(() => {
    if (!open) return;
    const t = requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: 'end' }));
    return () => cancelAnimationFrame(t);
  }, [open, filter]);

  return (
    <Sheet open={open} title="Журнал" onClose={onClose}>
      <div className={s.filters} role="tablist" aria-label="Що показувати">
        {FILTERS.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? s.filterOn : s.filter} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {days.length === 0 && <p className={s.empty}>Тут ще порожньо: історія пишеться з кожним кроком групи.</p>}

      {days.map((d) => (
        <section key={d.day} className={s.day}>
          <h3 className={s.dayTitle}>
            <span>{d.day ? `День ${d.day}` : 'Перші записи'}</span>
          </h3>
          {d.lines.map((l, i) => (
            <div key={i}>
              {l.watch !== undefined && <div className={s.watch}>{WATCH_NAMES[l.watch]}</div>}
              <p className={`${s.line} ${s[l.kind]} ${l.entry.secret ? s.secret : ''}`}>
                {l.entry.secret && <span className={s.tag}>потай · </span>}
                {l.entry.text}
              </p>
            </div>
          ))}
        </section>
      ))}
      <div ref={endRef} />
    </Sheet>
  );
}
