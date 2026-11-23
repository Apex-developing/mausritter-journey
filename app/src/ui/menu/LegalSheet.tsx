import { ExternalLink } from '../ExternalLink';
import { Sheet } from '../Sheet';
import { MAUSRITTER_COPYRIGHT, SRD_NOTICE, THIRD_PARTY_NOTICE } from './legal';
import s from './LegalSheet.module.css';

const LINKS: [string, string][] = [
  ['Mausritter — офіційний сайт гри', 'https://mausritter.com'],
  ['Ліцензія для сторонніх продуктів', 'https://mausritter.com/third-party-licence/'],
  ['Mausritter SRD і умови використання', 'https://mausritter.com/srd/terms/'],
  ['Creative Commons Attribution 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  ['Код застосунку на GitHub', 'https://github.com/Apex-developing/mausritter-journey'],
];

/** «Ліцензія і права»: хто зробив, на яких умовах, де оригінал гри. */
export function LegalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="Ліцензія і права" onClose={onClose}>
      <p>
        Mausritter Journey — неофіційний безкоштовний помічник для настільної рольової гри Mausritter. Застосунок не пов'язаний з Losing Games
        і не є офіційним продуктом Mausritter. Щоб грати, вам знадобляться правила — їх можна знайти на сайті гри.
      </p>
      <p>Правила й механіки використано на умовах Mausritter SRD (ліцензія CC BY 4.0) і ліцензії Mausritter для сторонніх продуктів. Ілюстрації з книги не використовуються.</p>

      <blockquote className={s.notice} lang="en">
        <p>{THIRD_PARTY_NOTICE}</p>
        <p>{SRD_NOTICE}</p>
        <p>{MAUSRITTER_COPYRIGHT}</p>
      </blockquote>

      <ul className={s.links}>
        {LINKS.map(([label, href]) => (
          <li key={href}>
            <ExternalLink href={href}>{label} ↗</ExternalLink>
          </li>
        ))}
      </ul>

      <p className={s.by} lang="en">
        Made by Sergii Trynchuk / Apex-Developing, 2026
      </p>
    </Sheet>
  );
}
