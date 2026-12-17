/**
 * Інші проєкти автора й посилання на підтримку через itch.io (SPEC, Етап 7.6).
 * Щоб додати проєкт: обкладинку 630×500 покласти в public/promo/, рядок — у PROJECTS.
 */

export interface PromoProject {
  /** Стабільний ідентифікатор; збігається з назвою сторінки на itch. */
  id: string;
  title: string;
  /** Один рядок про гру. */
  tagline: string;
  url: string;
  /** Файл у public/promo/ (630×500, як обкладинка itch). Без нього — заглушка з ініціалами. */
  cover?: string;
  /** Мова назви й рядка опису, для читачів екрана й переносів. */
  lang?: 'uk' | 'en';
  /** Заглушка для розробки: на сайті не показується. */
  draft?: boolean;
}

/** Ця гра в ротації не показується. */
export const SELF_ID = 'mausritter-journey';

/** Основний сайт — для підказки про збереження у версії на itch. */
export const MAIN_SITE_URL = 'https://apex-developing.github.io/mausritter-journey/';

/** Сторінка Mausritter Journey на itch. Поки порожньо — посилання «Підтримати» не показується. */
export const ITCH_PAGE_URL = '';

export const PROJECTS: PromoProject[] = [
  // Заглушки, щоб бачити банер під час розробки. Замінити справжніми проєктами.
  { id: 'draft-1', title: 'Проєкт перший', tagline: 'Тут буде один рядок про гру', url: 'https://itch.io', draft: true },
  { id: 'draft-2', title: 'Second Project', tagline: 'A one-line pitch goes here', url: 'https://itch.io', lang: 'en', draft: true },
  { id: 'draft-3', title: 'Проєкт третій', tagline: 'Ще одна гра автора', url: 'https://itch.io', draft: true },
];

/** Проєкти для показу: без цієї гри, заглушки — лише в режимі розробки. */
export function visibleProjects(list: PromoProject[], dev: boolean): PromoProject[] {
  return list.filter((p) => p.id !== SELF_ID && (dev || !p.draft));
}

/** Індекс по колу: -1 від нуля — останній, n — знову нуль. */
export function wrapIndex(i: number, n: number): number {
  if (n <= 0) return 0;
  return ((i % n) + n) % n;
}

/**
 * З якого проєкту почати показ. Збережений номер — черговий після минулого візиту;
 * якщо його немає або він зіпсований — випадковий.
 */
export function startIndex(stored: string | null, n: number, random: () => number = Math.random): number {
  if (n <= 0) return 0;
  const k = stored === null ? NaN : Number.parseInt(stored, 10);
  return Number.isFinite(k) ? wrapIndex(k, n) : Math.floor(random() * n);
}

/** Посилання одразу на вікно оплати «скільки хочеш». Null — сторінки ще немає. */
export function supportUrl(page: string = ITCH_PAGE_URL): string | null {
  const base = page.trim().replace(/\/+$/, '');
  return base ? `${base}/purchase` : null;
}

/** Дві літери для заглушки обкладинки. */
export function initials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
