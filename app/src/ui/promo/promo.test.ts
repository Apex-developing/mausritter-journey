import { describe, expect, it } from 'vitest';
import { initials, SELF_ID, startIndex, supportUrl, visibleProjects, wrapIndex, type PromoProject } from './promo';

const p = (id: string, draft = false): PromoProject => ({ id, title: id, tagline: '', url: 'https://itch.io', draft });

describe('promo', () => {
  it('ховає цю гру і заглушки на сайті', () => {
    const list = [p(SELF_ID), p('a'), p('b', true)];
    expect(visibleProjects(list, false).map((x) => x.id)).toEqual(['a']);
    expect(visibleProjects(list, true).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('ходить по колу в обидва боки', () => {
    expect(wrapIndex(5, 5)).toBe(0);
    expect(wrapIndex(-1, 5)).toBe(4);
    expect(wrapIndex(7, 5)).toBe(2);
    expect(wrapIndex(3, 0)).toBe(0);
  });

  it('продовжує чергу з минулого візиту, інакше випадково', () => {
    expect(startIndex('3', 5)).toBe(3);
    expect(startIndex('6', 5)).toBe(1);
    expect(startIndex(null, 5, () => 0.99)).toBe(4);
    expect(startIndex('сміття', 4, () => 0.5)).toBe(2);
    expect(startIndex('2', 0)).toBe(0);
  });

  it('веде одразу на оплату, а без сторінки — нікуди', () => {
    expect(supportUrl('https://apex.itch.io/mausritter-journey/')).toBe('https://apex.itch.io/mausritter-journey/purchase');
    expect(supportUrl('  ')).toBeNull();
  });

  it('бере ініціали з двох слів', () => {
    expect(initials('проєкт перший другий')).toBe('ПП');
    expect(initials('Solo')).toBe('S');
  });
});
