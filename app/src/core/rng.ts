/**
 * Детермінований генератор випадкових чисел із зерном.
 *
 * Одне зерно завжди дає ту саму послідовність — тому одна кампанія
 * відтворюється з рядка `seed`, а кожен крок генерації світу може взяти
 * власну «гілку» через `fork(label)` і бути перекинутий незалежно від інших.
 */

export interface Rng {
  /** Число в [0, 1). */
  next(): number;
  /** Ціле в [min, max] включно. */
  int(min: number, max: number): number;
  /** Випадковий елемент непорожнього масиву. */
  pick<T>(items: readonly T[]): T;
  /** Перемішана копія масиву (Фішер — Єйтс). */
  shuffle<T>(items: readonly T[]): T[];
  /** Незалежна гілка: той самий батько + та сама мітка = та сама гілка. */
  fork(label: string): Rng;
  /** Рядок-зерно, з якого створено цей генератор. */
  readonly seed: string;
}

/** cyrb128: швидкий 128-бітний хеш рядка → чотири 32-бітні слова для sfc32. */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32: маленький, швидкий і якісний PRNG з 128-бітним станом. */
function sfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

export function createRng(seed: string): Rng {
  const next = sfc32(...cyrb128(seed));
  // Перші значення sfc32 слабо перемішані — прокручуємо.
  for (let i = 0; i < 12; i++) next();

  const rng: Rng = {
    seed,
    next,
    int(min, max) {
      if (max < min) throw new RangeError(`int(${min}, ${max})`);
      return min + Math.floor(next() * (max - min + 1));
    },
    pick(items) {
      if (items.length === 0) throw new RangeError('pick() з порожнього масиву');
      return items[Math.floor(next() * items.length)];
    },
    shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    fork(label) {
      return createRng(`${seed}/${label}`);
    },
  };
  return rng;
}

/** Нове зерно для кампанії: коротке, читабельне, щоб ним можна було поділитися. */
export function randomSeed(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}
