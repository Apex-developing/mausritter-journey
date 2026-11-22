import type { Campaign } from '../../core/campaign';
import { distance } from '../../core/hex';
import type { Mouse } from '../../core/model';
import { hasCondition } from '../../core/needs';
import { wt } from '../../data/worldText';
import { hexesWord } from './travel';

/** Куди веде підказка: відкрити картку гекса, подорож, табір чи чутки. */
export type HintAction = 'here' | 'travel' | 'camp' | 'rumours';

export interface Hint {
  text: string;
  action: HintAction;
  /** Підпис кнопки дії. */
  label: string;
}

const LABEL: Record<HintAction, string> = { here: 'Тут', travel: 'Подорож', camp: 'Табір', rumours: 'Чутки' };
const hint = (text: string, action: HintAction, label = LABEL[action]): Hint => ({ text, action, label });

/** Чи заходила група до локації: хоч одна кімната вже не схована. */
export function siteVisited(c: Campaign, siteId: string): boolean {
  const st = c.sites[siteId];
  return !!st && Object.values(st.rooms).some((r) => r.state !== 'hidden');
}

/**
 * «Що далі?» для гри без Майстра: одна найважливіша порада на зараз.
 * Спершу потреби групи (рани, втома, їжа), потім гекс під ногами, потім мета на мапі.
 * Лише читає стан — нічого не кидає й не змінює.
 */
export function nextStep(c: Campaign, mice: Record<string, Mouse>): Hint | null {
  if (c.mode !== 'oracle' || c.gmView || c.combat || c.currentSite) return null;
  const party = c.playerIds.map((id) => mice[id]).filter((m): m is Mouse => !!m);

  if (party.some((m) => m.hp.current * 2 <= m.hp.max)) return hint('Мишенята поранені: відпочиньте, перш ніж іти далі.', 'camp');
  if (party.some((m) => hasCondition(m, 'condition.exhausted'))) return hint('Хтось Виснажений: тривалий відпочинок зніме цей стан.', 'camp');
  if (!c.clock.ateToday && c.clock.watch >= 2) return hint('Сьогодні ще не їли: поїжте до кінця доби, інакше стан Голодний.', 'camp');

  const hex = c.world.hexes[c.partyHex - 1];
  const hs = c.hexes[c.partyHex];
  // Головну локацію відвідали — справу, можливо, зроблено: замовник живе вдома.
  // Повернулися до нього — звіт важливіший за орієнтир; деінде — спершу те, що під ногами.
  const mainSite = c.world.sites.find((x) => x.main);
  const giver = c.world.settlements.find((x) => x.questGiver);
  const questBack = !!mainSite && !!giver && siteVisited(c, mainSite.id) && !c.ended;
  if (questBack && giver.hexN === c.partyHex) return hint('Розкажіть замовникові, чим скінчилася справа, — і квест виконано.', 'here', 'Звітувати');

  if (!(hs.explored ?? []).includes('landmark')) {
    return hint(`Дослідіть «${hs.landmarkText || wt(hex.landmarkId)}» — тут може бути знахідка чи чутка.`, 'here', 'Дослідити');
  }
  if (hex.site && !siteVisited(c, hex.site)) {
    const site = c.world.sites.find((x) => x.id === hex.site);
    return hint(`Тут вхід до «${wt(site?.structureId)}». Увійдіть, коли будете готові.`, 'here', 'До входу');
  }
  if (questBack) {
    return hint(`Справу зроблено? Поверніться до замовника: гекс ${giver.hexN}, звідси ${hexesWord(distance(c.world.hexes[giver.hexN - 1], hex))}.`, 'travel');
  }
  if (hex.settlement !== undefined && c.rumoursHeard.length === 0) return hint('Порозпитуйте місцевих: почуйте чутку про околиці.', 'rumours');

  // Найближчий гекс, про який уже знають (квест, чутка, стежка), але де ще не були.
  const known = c.world.hexes
    .filter((h) => c.hexes[h.n].state === 'known')
    .sort((a, b) => distance(a, hex) - distance(b, hex))[0];
  if (known) {
    const main = c.world.sites.find((x) => x.main)?.hexN === known.n;
    const far = hexesWord(distance(known, hex));
    return hint(`${main ? 'Квест веде' : 'Чутка веде'} до гекса ${known.n} — звідси ${far}.`, 'travel');
  }

  if (mainSite && !siteVisited(c, mainSite.id) && mainSite.hexN !== c.partyHex) {
    return hint(`Головна локація квесту — гекс ${mainSite.hexN}, звідси ${hexesWord(distance(c.world.hexes[mainSite.hexN - 1], hex))}.`, 'travel');
  }
  return hint('Рушайте в туман: торкніться сусіднього гекса на мапі.', 'travel');
}
