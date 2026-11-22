import { create } from 'zustand';
import { prefersReducedMotion } from '../platform';
import { getSetting, setSetting } from './db';

/**
 * Налаштування застосунку (SPEC 8.4): гра, вигляд, рух і якість мапи.
 * Зберігаються локально, як і все інше; пристрій — свої налаштування.
 */
export interface AppSettings {
  /** system — як у системі (prefers-reduced-motion), reduced — завжди менше, full — завжди повністю. */
  motion: 'system' | 'reduced' | 'full';
  quality: 'auto' | 'high' | 'low';
  /** Кубики за замовчуванням для нових пригод; у самій пригоді можна змінити. */
  dice: 'app' | 'physical';
  /** Розмір тексту: large — на ~12% більше (читати з телефона за столом). */
  textSize: 'normal' | 'large';
  /** Підказки «Що далі?» у грі без Майстра. */
  hints: boolean;
}

const KEY = 'app.settings';
const DEFAULTS: AppSettings = { motion: 'system', quality: 'auto', dice: 'app', textSize: 'normal', hints: true };

interface SettingsState extends AppSettings {
  load(): Promise<void>;
  set(patch: Partial<AppSettings>): void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  async load() {
    const saved = await getSetting<AppSettings>(KEY);
    if (saved) set({ ...DEFAULTS, ...saved });
    applyAttrs(get());
  },
  set(patch) {
    set(patch);
    const { motion, quality, dice, textSize, hints } = get();
    void setSetting(KEY, { motion, quality, dice, textSize, hints });
    applyAttrs(get());
  },
}));

export function reducedMotion(s: Pick<AppSettings, 'motion'>): boolean {
  return s.motion === 'reduced' || (s.motion === 'system' && prefersReducedMotion());
}

/** CSS-анімації й розмір тексту перемикаються атрибутами на <html> (див. index.css). */
function applyAttrs(s: AppSettings) {
  const html = document.documentElement;
  html.toggleAttribute('data-reduced-motion', reducedMotion(s));
  html.toggleAttribute('data-large-text', s.textSize === 'large');
}
