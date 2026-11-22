import type { AdventureSite } from '../core/sitegen';
import type { Settlement, WorldHex } from '../core/worldgen';

/**
 * Позначки поверх тла гекса (SPEC 9): які PNG шукати для ключового місця.
 * Повертає ключі від найточнішого до найзагальнішого — підставляється перший,
 * що є в маніфесті; немає жодного — застосунок малює позначку кодом.
 */

/** Розмір поселення (с. 28) → три розміри позначки. */
export function settlementTier(size: number): 'small' | 'medium' | 'large' {
  return size <= 2 ? 'small' : size <= 4 ? 'medium' : 'large';
}

/** Споруда локації (с. 35, к20) → вид позначки. Шість видів, щоб не малювати 20 картинок. */
export const SITE_KIND: Record<number, SiteMarkerKind> = {
  1: 'temple', // храм Культу кажана
  2: 'ruin', // сторожова вежа
  3: 'ruin', // садиба шляхтича
  4: 'dwelling', // зимовий склад
  5: 'crypt', // могильник
  6: 'cave', // нори кроликів чи лисиць
  7: 'ruin', // покинутий замок давнього роду
  8: 'crypt', // кріпта під храмом
  9: 'cave', // мурашині тунелі
  10: 'dwelling', // прогризене дерево
  11: 'tower', // вежа чарівника
  12: 'dwelling', // сільський млин
  13: 'lair', // гніздо щурячого короля
  14: 'lair', // скелет великого звіра
  15: 'tower', // відьомська академія
  16: 'temple', // сторожка Царства фей
  17: 'cave', // глибока шахта
  18: 'lair', // схованка бандита
  19: 'cave', // природна печера
  20: 'ruin', // мишаче поселення
};
export type SiteMarkerKind = 'ruin' | 'cave' | 'tower' | 'lair' | 'temple' | 'crypt' | 'dwelling';

/** Укриття (деталі с. 27) → вид позначки. */
const SAFE_KIND: Record<string, string> = {
  'hexdetail.2.3': 'house', // придорожній будинок привітної миші
  'hexdetail.2.6': 'hermit', // хатина відлюдника
  'hexdetail.4.2': 'shrine', // самотня святиня
  'hexdetail.4.6': 'nature', // мирний природний об'єкт
};

export function markerKeys(hex: WorldHex, settlement?: Settlement, site?: AdventureSite): string[] {
  if (settlement) {
    const kin = (settlement.kinId ?? 'kin.mouse').replace('kin.', '');
    const tier = settlementTier(settlement.size);
    const keys = [`marker.settlement.${kin}.${tier}`, `marker.settlement.${tier}`, 'marker.settlement'];
    return hex.role === 'home' ? ['marker.home', ...keys] : keys;
  }
  if (site) {
    const n = Number(site.structureId.split('.').pop());
    const kind = SITE_KIND[n] ?? 'ruin';
    const keys = [`marker.site.${kind}`, 'marker.site'];
    return site.main ? ['marker.site.main', ...keys] : keys;
  }
  if (hex.role === 'safe' || SAFE_KIND[hex.detailId]) {
    const kind = SAFE_KIND[hex.detailId];
    return kind ? [`marker.safe.${kind}`, 'marker.safe'] : ['marker.safe'];
  }
  return [];
}
