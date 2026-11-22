/**
 * Гекси з пласким верхом в осьових координатах (q, r).
 *
 * Нумерація повторює шаблон «Mausritter-hex-pattern.pdf»: 1 — центр,
 * далі по кільцях за годинниковою стрілкою, кожне кільце починається з
 * гекса прямо на північ (2, 8, 20, 38…).
 */

export interface Axial {
  q: number;
  r: number;
}

/** Напрямки для гекса з пласким верхом; північ — (0, −1). */
export const DIRS = {
  n: { q: 0, r: -1 },
  ne: { q: 1, r: -1 },
  se: { q: 1, r: 0 },
  s: { q: 0, r: 1 },
  sw: { q: -1, r: 1 },
  nw: { q: -1, r: 0 },
} as const satisfies Record<string, Axial>;

const NEIGHBOUR_DIRS: Axial[] = Object.values(DIRS);

/** Порядок обходу кільця від північного кута за годинниковою стрілкою. */
const RING_WALK: Axial[] = [DIRS.se, DIRS.s, DIRS.sw, DIRS.nw, DIRS.n, DIRS.ne];

export const add = (a: Axial, b: Axial): Axial => ({ q: a.q + b.q, r: a.r + b.r });
export const scale = (a: Axial, k: number): Axial => ({ q: a.q * k, r: a.r * k });
export const key = (a: Axial): string => `${a.q},${a.r}`;

export function distance(a: Axial, b: Axial = { q: 0, r: 0 }): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function neighbours(a: Axial): Axial[] {
  return NEIGHBOUR_DIRS.map((d) => add(a, d));
}

/** Кількість гексів у «квітці» радіуса r: 1, 7, 19, 37, 61… */
export function hexCount(radius: number): number {
  return 3 * radius * (radius + 1) + 1;
}

/** Гекси кільця `radius` у порядку нумерації шаблону. */
export function ring(radius: number): Axial[] {
  if (radius === 0) return [{ q: 0, r: 0 }];
  const out: Axial[] = [];
  let cur = scale(DIRS.n, radius);
  for (const dir of RING_WALK) {
    for (let step = 0; step < radius; step++) {
      out.push(cur);
      cur = add(cur, dir);
    }
  }
  return out;
}

export interface NumberedHex extends Axial {
  /** Номер як на паперовому шаблоні, від 1. */
  n: number;
  ring: number;
}

/** Уся мапа радіуса `radius` зі спіральною нумерацією. */
export function spiral(radius: number): NumberedHex[] {
  const out: NumberedHex[] = [];
  for (let r = 0; r <= radius; r++) {
    for (const h of ring(r)) out.push({ ...h, n: out.length + 1, ring: r });
  }
  return out;
}

/** Центр гекса в пікселях; `size` — відстань від центру до кута. */
export function toPixel(a: Axial, size: number): { x: number; y: number } {
  return {
    x: size * 1.5 * a.q,
    y: size * Math.sqrt(3) * (a.r + a.q / 2),
  };
}

/** Шість кутів гекса з пласким верхом відносно центру. */
export function corners(size: number): { x: number; y: number }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i;
    return { x: size * Math.cos(angle), y: size * Math.sin(angle) };
  });
}
