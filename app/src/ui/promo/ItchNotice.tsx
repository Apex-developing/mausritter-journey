import { useState } from 'react';
import { IS_ITCH } from '../../platform';
import { ExternalLink } from '../ExternalLink';
import { MAIN_SITE_URL } from './promo';
import s from './ItchNotice.module.css';

const SEEN_KEY = 'mr.itch.notice';

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Лише у версії на itch: збереження живуть на домені itch, окремо від основного сайту,
 * а Safari може стерти дані фрейму після тижня без відвідувань.
 */
export function ItchNotice() {
  const [hidden, setHidden] = useState(seen);
  if (!IS_ITCH || hidden) return null;
  return (
    <aside className={s.notice}>
      <p>
        Ви граєте на itch.io. Пригоди тут зберігаються окремо від основного сайту, а Safari може стерти їх, якщо довго не відкривати гру. Для
        довгих кампаній зберігайте пригоду у файл у «Моїх пригодах» або грайте на <ExternalLink href={MAIN_SITE_URL}>основному сайті ↗</ExternalLink>
        — там гру можна й встановити на телефон.
      </p>
      <button
        className={s.ok}
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(SEEN_KEY, '1');
          } catch {
            /* покажемо ще раз наступного візиту — не страшно */
          }
        }}
      >
        Зрозуміло
      </button>
    </aside>
  );
}
