/**
 * Єдине місце, яке знає про оболонку: звичайний сайт, встановлена PWA
 * чи Telegram Mini App. Решта коду викликає лише функції звідси.
 */

export type Shell = 'web' | 'pwa' | 'telegram';

/**
 * Збірка для itch.io (`npm run build:itch`): гра у фреймі на домені itch, без
 * сервіс-воркера, зі збереженнями окремо від основного сайту.
 */
export const IS_ITCH = import.meta.env.VITE_TARGET === 'itch';

type HapticStyle = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';

/** Мінімальний опис window.Telegram.WebApp — лише те, що використовуємо. */
interface TelegramWebApp {
  ready(): void;
  expand(): void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  isVersionAtLeast(v: string): boolean;
  openLink?: (url: string) => void;
  colorScheme: 'light' | 'dark';
  platform: string;
  HapticFeedback?: {
    impactOccurred(style: HapticStyle): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  BackButton?: {
    show(): void;
    hide(): void;
    onClick(cb: () => void): void;
    offClick(cb: () => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const TG_FLAG = 'mr.shell.telegram';

/**
 * Telegram передає параметри запуску в хеші (#tgWebAppData=…). Після першої
 * навігації хеш зникає, тому запам'ятовуємо прапорець у sessionStorage.
 */
function launchedFromTelegram(): boolean {
  const hash = location.hash;
  if (hash.includes('tgWebAppData') || hash.includes('tgWebAppPlatform')) {
    try {
      sessionStorage.setItem(TG_FLAG, '1');
    } catch {
      /* приватний режим — не страшно */
    }
    return true;
  }
  try {
    return sessionStorage.getItem(TG_FLAG) === '1';
  } catch {
    return false;
  }
}

let shell: Shell = 'web';
let tg: TelegramWebApp | undefined;

export function getShell(): Shell {
  return shell;
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Не вдалося завантажити ${src}`));
    document.head.appendChild(s);
  });
}

/** Викликати один раз до першого рендеру. */
export async function initPlatform(): Promise<Shell> {
  if (launchedFromTelegram()) {
    try {
      // Скрипт вантажимо лише всередині Telegram, щоб сайт і PWA працювали офлайн.
      await loadScript('https://telegram.org/js/telegram-web-app.js?59');
      tg = window.Telegram?.WebApp;
    } catch {
      tg = undefined;
    }
  }

  if (tg) {
    shell = 'telegram';
    tg.ready();
    tg.expand();
    // Bot API 7.7+: свайп униз по листу не повинен згортати застосунок.
    if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes?.();
    if (tg.isVersionAtLeast('6.1')) {
      tg.setHeaderColor?.('#1F2A44');
      tg.setBackgroundColor?.('#1F2A44');
    }
  } else if (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  ) {
    shell = 'pwa';
  }

  document.documentElement.dataset.shell = shell;
  void requestPersistentStorage();
  return shell;
}

/** Тактильний відгук: Telegram має власний API, Android-браузери — vibrate, iOS Safari — нічого. */
export function haptic(kind: 'tap' | 'press' | 'drop' | 'error' | 'success' | 'warning' = 'tap'): void {
  const h = tg?.HapticFeedback;
  if (h) {
    if (kind === 'tap') h.selectionChanged();
    else if (kind === 'press') h.impactOccurred('medium');
    else if (kind === 'drop') h.impactOccurred('light');
    else h.notificationOccurred(kind);
    return;
  }
  const pattern = { tap: 5, press: 15, drop: 8, error: [20, 40, 20], success: 10, warning: [15, 30, 15] }[kind];
  navigator.vibrate?.(pattern);
}

/**
 * Зовнішнє посилання. У Telegram — системний браузер через openLink (інакше сторінка
 * відкриється всередині Mini App і закриє гру). Повертає true, якщо відкрили самі;
 * false — нехай браузер відкриє посилання як звичайно (нова вкладка).
 */
export function openExternal(url: string): boolean {
  if (!tg?.openLink) return false;
  tg.openLink(url);
  return true;
}

/**
 * Кнопка «Назад»: у Telegram — системна кнопка в шапці, у браузері — історія.
 * Повертає функцію відписки.
 */
export function onBack(handler: () => void): () => void {
  const back = tg?.BackButton;
  if (back) {
    back.onClick(handler);
    back.show();
    return () => {
      back.offClick(handler);
      back.hide();
    };
  }
  // У браузері кожна відкрита панель — запис в історії, а обробники — стек.
  // Закриття панелі кодом прибирає запис через history.back(), і цей
  // асинхронний popstate треба проігнорувати, інакше він закриє наступну панель.
  ensurePopListener();
  const entry = () => handler();
  backStack.push(entry);
  history.pushState({ mrBack: true }, '');
  return () => {
    const i = backStack.indexOf(entry);
    if (i < 0) return; // уже закрито кнопкою «Назад»
    backStack.splice(i, 1);
    ignorePops++;
    history.back();
  };
}

const backStack: (() => void)[] = [];
let ignorePops = 0;
let popListening = false;

function ensurePopListener() {
  if (popListening) return;
  popListening = true;
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--;
      return;
    }
    backStack.pop()?.();
  });
}

/** Просимо браузер не стирати IndexedDB при нестачі місця (SPEC 7). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
