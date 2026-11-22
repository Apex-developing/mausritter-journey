import type { ButtonHTMLAttributes } from 'react';
import { haptic } from '../platform';
import s from './Button.module.css';

type Variant = 'primary' | 'ghost' | 'danger' | 'magic';

export function Button({
  variant = 'primary',
  className,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...rest}
      className={[s.button, s[variant], className].filter(Boolean).join(' ')}
      onClick={(e) => {
        haptic('tap');
        onClick?.(e);
      }}
    />
  );
}
