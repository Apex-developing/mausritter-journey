import type { ReactNode } from 'react';

/** Прості лінійні іконки панелі дій: колір від тексту, розмір від шрифту. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="1.5em" height="1.5em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

/** Лупа — роздивитися гекс під ногами. */
export const IconHere = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="M15 15l5 5" />
  </Icon>
);

/** Компас — подорож. */
export const IconTravel = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M15.5 8.5l-2 5-5 2 2-5z" />
  </Icon>
);

/** Багаття — табір. */
export const IconCamp = () => (
  <Icon>
    <path d="M4 20l16-4M4 16l16 4" />
    <path d="M12 14c-2.5 0-4-1.7-4-3.8 0-2.4 2-3.7 2.6-6.2 1.6 1.2 2.3 2.5 2.4 3.6.6-.6 1-1.3 1.1-2.1C15.5 6.7 16 8.4 16 10.2 16 12.3 14.5 14 12 14z" />
  </Icon>
);

/** Кубик — оракул і кидки. */
export const IconOracle = () => (
  <Icon>
    <rect x="4" y="4" width="16" height="16" rx="3.5" />
    <circle cx="8.5" cy="8.5" r=".6" fill="currentColor" />
    <circle cx="12" cy="12" r=".6" fill="currentColor" />
    <circle cx="15.5" cy="15.5" r=".6" fill="currentColor" />
  </Icon>
);

/** Книга — журнал. */
export const IconLog = () => (
  <Icon>
    <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z" />
    <path d="M12 6.5v13" />
  </Icon>
);
