/**
 * Асети з public/assets/manifest.json (SPEC 9). Немає файлу — є заглушка:
 * кожен компонент спершу питає `assetUrl(key)` і лише тоді малює картинку.
 * Додати PNG = покласти файл у public/assets і запустити `npm run assets`.
 */

let files: Record<string, string> = {};

export async function loadManifest(): Promise<void> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}assets/manifest.json`, { cache: 'no-cache' });
    if (res.ok) files = ((await res.json()) as { files?: Record<string, string> }).files ?? {};
  } catch {
    files = {}; // офлайн без кешу або файлу немає — працюємо із заглушками
  }
}

export function assetUrl(key: string): string | null {
  const f = files[key];
  return f ? `${import.meta.env.BASE_URL}assets/${f}` : null;
}

/** Ключ картинки предмета: закляття і стани — `spell.*`, `condition.*`; решта — `item.<id>`. */
export function itemAssetKey(defId: string): string {
  return defId.startsWith('spell.') || defId.startsWith('condition.') ? defId : `item.${defId}`;
}

/**
 * Лицьова сторона гекса: `hex.<type>.<n>` (кілька варіантів на тип), сезонний варіант
 * `hex.<type>.<n>.<season>` має пріоритет. Варіант обираємо за номером гекса — стабільно.
 */
export function hexFaceUrl(type: string, hexN: number, season?: string): string | null {
  const variants = Object.keys(files)
    .filter((k) => new RegExp(`^hex\\.${type}\\.\\d+$`).test(k))
    .sort();
  if (!variants.length) return null;
  const base = variants[hexN % variants.length];
  return (season && assetUrl(`${base}.${season}`)) || assetUrl(base);
}

export const portraitUrl = (portrait: string | undefined, small: boolean): string | null => {
  if (!portrait) return null;
  const id = portrait.replace(/^hero\./, '');
  return (small && assetUrl(`token.${id}`)) || assetUrl(`hero.${id}`);
};

/** Перший ключ зі списку, для якого є файл (найточніша позначка → найзагальніша). */
export function firstAsset(keys: string[]): string | null {
  for (const k of keys) {
    const url = assetUrl(k);
    if (url) return url;
  }
  return null;
}
