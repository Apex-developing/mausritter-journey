import type { HexType } from './world';

/**
 * Грабельні раси (рішення гравця, SPEC 1.4): класичне фентезі звірят.
 * Миші — аналог людей, кроти — гномів, бурундуки — полуросликів, їжаки — ще один лісовий народ.
 * Механіку правил не змінюють: кожна раса дає одну особливість (домашнє правило), текст — у data/uk/kin.ts.
 */
export const KINS = ['kin.mouse', 'kin.mole', 'kin.chipmunk', 'kin.hedgehog'] as const;
export type KinId = (typeof KINS)[number];

/** Випадкова раса к6: миші найчисленніші в мишачому королівстві. */
export const KIN_D6: KinId[] = ['kin.mouse', 'kin.mouse', 'kin.mouse', 'kin.mole', 'kin.chipmunk', 'kin.hedgehog'];

/** Хто живе в поселенні залежно від місцевості: [раса, вага]. */
export const SETTLEMENT_KIN: Record<HexType, [KinId, number][]> = {
  countryside: [['kin.mouse', 7], ['kin.hedgehog', 3]],
  forest: [['kin.chipmunk', 6], ['kin.mouse', 3], ['kin.hedgehog', 1]],
  river: [['kin.mouse', 1]],
  hills: [['kin.mole', 7], ['kin.mouse', 3]],
  mountains: [['kin.mole', 1]],
  swamp: [['kin.hedgehog', 1]],
};
