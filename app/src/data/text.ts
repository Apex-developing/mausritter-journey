import type { ItemInstance } from '../core/model';
import { BACKGROUND_NAMES, BIRTHSIGN_TEXT, COAT_TEXT, DETAIL_TEXT, HIRELING_TEXT } from './uk/character';
import { ITEM_TEXT, type ItemText } from './uk/items';
import { KIN_TEXT } from './uk/kin';

/**
 * Єдина точка доступу до текстів таблиць. Коли з'являться інші мови,
 * тут обиратиметься словник за мовою; решта коду не зміниться.
 */

export function itemText(defId: string): ItemText {
  return ITEM_TEXT[defId] ?? { name: defId };
}

export function itemName(it: Pick<ItemInstance, 'defId' | 'customName'>): string {
  return it.customName || itemText(it.defId).name;
}

export const backgroundName = (id?: string) => (id ? BACKGROUND_NAMES[id] ?? id : '');
export const birthsign = (id?: string) => (id ? BIRTHSIGN_TEXT[id] : undefined);
export const coatName = (colour?: string, pattern?: string) =>
  [colour && COAT_TEXT[colour], pattern && COAT_TEXT[pattern]].filter(Boolean).join(', ');
export const detailName = (id?: string) => (id ? DETAIL_TEXT[id] ?? '' : '');
export const hirelingName = (id?: string) => (id ? HIRELING_TEXT[id] ?? id : '');

export const kinText = (id?: string) => KIN_TEXT[id ?? 'kin.mouse'] ?? KIN_TEXT['kin.mouse'];
