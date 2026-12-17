import { ExternalLink } from '../ExternalLink';
import { supportUrl } from './promo';

/** «Підтримати автора на itch» — одразу вікно оплати «скільки хочеш». Без сторінки на itch не показується. */
export function SupportLink({ className, children = 'Підтримати автора на itch ↗' }: { className?: string; children?: string }) {
  const url = supportUrl();
  if (!url) return null;
  return (
    <ExternalLink href={url} className={className}>
      {children}
    </ExternalLink>
  );
}
