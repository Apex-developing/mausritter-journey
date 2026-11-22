import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { Mouse } from '../../core/model';
import { parseFile, toFile } from '../../state/migrations';

/**
 * Мишеня в посиланні (SPEC 2.4): увесь файл мишеняти, стиснутий lz-string,
 * лежить після `#m=`. Хеш не йде на сервер — дані бачать лише двоє пристроїв.
 */
const PREFIX = '#m=';

export function mouseLink(mouse: Mouse, hirelings: Mouse[]): string {
  const packed = compressToEncodedURIComponent(JSON.stringify(toFile(mouse, hirelings)));
  return `${location.origin}${location.pathname}${PREFIX}${packed}`;
}

export async function shareMouseLink(mouse: Mouse, hirelings: Mouse[]): Promise<'shared' | 'copied' | 'failed'> {
  const url = mouseLink(mouse, hirelings);
  if (navigator.share) {
    try {
      await navigator.share({ title: mouse.name, url });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'failed';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Мишеня з поточного хешу або null; хеш одразу прибираємо, щоб не імпортувати двічі. */
export function takeMouseFromHash(): { mouse: Mouse; hirelings: Mouse[] } | null {
  if (!location.hash.startsWith(PREFIX)) return null;
  const packed = location.hash.slice(PREFIX.length);
  history.replaceState(null, '', location.pathname + location.search);
  const json = decompressFromEncodedURIComponent(packed);
  if (!json) throw new Error('Посилання пошкоджене: не вдалося розпакувати мишеня.');
  return parseFile(json);
}
