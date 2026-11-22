import { describe, expect, it } from 'vitest';
import { generateWorld } from '../core/worldgen';
import { questText, rumourText, settlementLines, siteLines } from './worldText';

describe('зв’язні тексти світу', () => {
  const worlds = Array.from({ length: 40 }, (_, i) => generateWorld({ seed: `prose-${i}`, radius: 3 }));

  it('квест — одна історія про головну локацію, без сирих ідентифікаторів', () => {
    for (const w of worlds) {
      const main = w.sites.find((s) => s.main)!;
      const text = questText(w);
      expect(text).toContain(`гекс ${main.hexN}`);
      expect(text).not.toMatch(/(quest|hook|site)\.[a-z]/);
      // Деталь гачка випливає з локації: компонент — із таємниці, шкода — від мешканців.
      if (w.quest.hookId === 'hook.3') expect(w.quest.problemId).toBe(`quest.component.${main.secretId.split('.').pop()}`);
      if (w.quest.hookId === 'hook.4') expect(w.quest.problemId).toBe(`quest.harm.${main.inhabitantsN}`);
    }
    expect(new Set(worlds.map((w) => w.quest.hookId)).size).toBe(6);
  });

  it('чутки й описи без сирих ідентифікаторів і з узгодженим родом', () => {
    for (const w of worlds) {
      const texts = [
        ...w.rumours.map((r) => rumourText(w, r)),
        ...w.settlements.flatMap(settlementLines),
        ...w.sites.flatMap((s) => Object.values(siteLines(s))),
      ];
      for (const t of texts) {
        expect(t).not.toMatch(/(settle|site|hexdetail|landmark)\.[a-z]/);
        expect(t).not.toMatch(/оселилися (злісна змія|рій|передовий|котячий)/);
      }
    }
  });

  it('у домі замовника замість випадкової події — квест', () => {
    for (const w of worlds) expect(settlementLines(w.settlements[0]).join(' ')).not.toContain('Коли ви приходите');
  });
});
