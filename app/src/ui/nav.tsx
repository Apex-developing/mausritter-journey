import { Button } from './Button';
import { useNav } from './navContext';

/** Кнопка «☰» у верхній смузі ігрових екранів — назад у головне меню. */
export function MenuButton() {
  const nav = useNav();
  return (
    <Button variant="ghost" onClick={nav.menu} aria-label="Головне меню">
      ☰
    </Button>
  );
}
