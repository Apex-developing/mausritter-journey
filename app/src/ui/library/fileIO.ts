import type { Mouse } from '../../core/model';
import { parseFile, toFile } from '../../state/migrations';

/**
 * Зберегти JSON у файл (SPEC 2.4, 7). На сенсорних пристроях (iPad, телефон, Telegram)
 * завантаження ненадійне, тож там — системне «Поділитися»; на комп'ютері — звичайне завантаження.
 */
export async function saveJsonFile(data: unknown, fileName: string, title: string): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  const name = `${fileName.replace(/[\\/:*?"<>|]+/g, '').trim() || 'mausritter'}`;
  const file = new File([json], name, { type: 'application/json' });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return; // користувач закрив меню
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportMouse(mouse: Mouse, hirelings: Mouse[]): Promise<void> {
  await saveJsonFile(toFile(mouse, hirelings), `${mouse.name}.mausritter.json`, mouse.name);
}

export async function readMouseFile(file: File) {
  return parseFile(await file.text());
}
