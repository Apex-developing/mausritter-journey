import type { AnchorHTMLAttributes } from 'react';
import { openExternal } from '../platform';

/** Посилання назовні: нова вкладка в браузері, системний браузер у Telegram. */
export function ExternalLink({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      {...rest}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (openExternal(href)) e.preventDefault();
      }}
    />
  );
}
