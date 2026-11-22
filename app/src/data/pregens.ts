import { buildMouse, type GeneratedMouse, type MouseSpec } from '../core/character';
import { createRng } from '../core/rng';

/**
 * Шість прегенерованих героїв (SPEC 6.1) — ролі збігаються з мініатюрами.
 *
 * Правила підбору:
 *  - ПЗ і зернятка — рівно ті, що дають потрібну передісторію (с. 7);
 *  - атрибути в межах 2–12, сильний атрибут ролі 10–11, найвищий завжди ≥ 10,
 *    щоб не спрацьовувало правило «слабкого мишеняти» з додатковими предметами;
 *  - сума атрибутів 26–28 (у середньому 3к6-два-найвищі дає ~8,5 на атрибут ≈ 25,5) —
 *    трохи сильніші за випадкових, як і годиться прегенам.
 */

export interface Pregen {
  id: string;
  role: string; // українська назва ролі для галереї
  spec: MouseSpec;
}

export const PREGENS: Pregen[] = [
  {
    id: 'leader',
    role: 'Лідер-мечник',
    spec: {
      name: 'Едмунд Талан',
      str: 9, dex: 8, wil: 11,
      hp: 6, pips: 6, // Збіднілий шляхтич: фетровий капелюх, парфуми
      weapon: 'weapon.sword',
      birthsignId: 'sign.star', coatId: 'coat.tan', patternId: 'pattern.solid', detailId: 'detail.23',
      portrait: 'hero.leader',
    },
  },
  {
    id: 'warrior',
    role: 'Воїн із молотом',
    spec: {
      name: 'Гіл Маслобік',
      str: 11, dex: 8, wil: 7,
      hp: 2, pips: 5, // Коваль: молот, напилок по металу
      weapon: 'weapon.dagger',
      birthsignId: 'sign.wheel', coatId: 'coat.chocolate', patternId: 'pattern.brindle', detailId: 'detail.11',
      portrait: 'hero.warrior',
    },
  },
  {
    id: 'thief',
    role: 'Злодій',
    spec: {
      name: 'Іриска Котосмуг',
      str: 7, dex: 11, wil: 8,
      hp: 5, pips: 3, // Обкрадач пасток: шматок сиру, клей
      weapon: 'weapon.needle',
      birthsignId: 'sign.acorn', coatId: 'coat.grey', patternId: 'pattern.flecked', detailId: 'detail.65',
      portrait: 'hero.thief',
    },
  },
  {
    id: 'archer',
    role: 'Лучник',
    spec: {
      name: 'Ларкспур Сніжко',
      str: 8, dex: 11, wil: 7,
      hp: 4, pips: 3, // Наїзник на горобцях: рибальський гачок, окуляри
      weapon: 'weapon.bow', // + сагайдак зі стрілами
      birthsignId: 'sign.storm', coatId: 'coat.white', patternId: 'pattern.banded', detailId: 'detail.55',
      portrait: 'hero.archer',
    },
  },
  {
    id: 'wizard',
    role: 'Чарівник',
    spec: {
      name: 'Одетта Зернопад',
      str: 6, dex: 9, wil: 11,
      hp: 1, pips: 1, // Піддослідний: Магічний снаряд, свинцевий плащ
      weapon: 'weapon.dagger',
      birthsignId: 'sign.moon', coatId: 'coat.blue', patternId: 'pattern.marbled', detailId: 'detail.56',
      portrait: 'hero.wizard',
    },
  },
  {
    id: 'healer',
    role: 'Цілитель',
    spec: {
      name: 'Ліщинка Обліпиха',
      str: 8, dex: 7, wil: 10,
      hp: 1, pips: 4, // Сільська відьма: Зцілення, ароматична паличка
      weapon: 'weapon.needle',
      birthsignId: 'sign.mother', coatId: 'coat.chocolate', patternId: 'pattern.patchy', detailId: 'detail.41',
      portrait: 'hero.healer',
    },
  },
];

/** Свіжа копія прегена; зерно фіксоване, тож uid однакові між запусками. */
export function instantiatePregen(id: string): GeneratedMouse {
  const p = PREGENS.find((x) => x.id === id);
  if (!p) throw new Error(`Невідомий преген: ${id}`);
  return buildMouse(createRng(`pregen/${id}`), p.spec);
}
