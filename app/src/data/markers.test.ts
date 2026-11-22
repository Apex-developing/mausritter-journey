import { describe, expect, it } from 'vitest';
import { generateWorld } from '../core/worldgen';
import { SITE_KIND, markerKeys, settlementTier } from './markers';

const world = generateWorld({ seed: 'markers', radius: 3 });

describe('PNG-позначки', () => {
  it('розміри поселень зводяться до трьох', () => {
    expect([1, 2, 3, 4, 5, 6].map(settlementTier)).toEqual(['small', 'small', 'medium', 'medium', 'large', 'large']);
  });

  it('дім: спершу marker.home, потім позначка поселення за расою й розміром', () => {
    const home = world.hexes[0];
    const keys = markerKeys(home, world.settlements[0]);
    expect(keys[0]).toBe('marker.home');
    expect(keys[1]).toMatch(/^marker\.settlement\.(mouse|mole|chipmunk|hedgehog)\.(small|medium|large)$/);
    expect(keys.at(-1)).toBe('marker.settlement');
  });

  it('головна локація має власну позначку, решта — за видом споруди', () => {
    const main = world.sites.find((s) => s.main)!;
    expect(markerKeys(world.hexes[main.hexN - 1], undefined, main)[0]).toBe('marker.site.main');
    const side = world.sites.find((s) => !s.main)!;
    expect(markerKeys(world.hexes[side.hexN - 1], undefined, side)[0]).toMatch(/^marker\.site\.[a-z]+$/);
  });

  it('усі 20 споруд мають вид позначки', () => {
    for (let n = 1; n <= 20; n++) expect(SITE_KIND[n]).toBeTruthy();
  });

  it('укриття за деталлю, звичайний гекс без позначки', () => {
    const safe = world.hexes.find((h) => h.role === 'safe' || ['hexdetail.2.3', 'hexdetail.2.6', 'hexdetail.4.2', 'hexdetail.4.6'].includes(h.detailId));
    if (safe) expect(markerKeys(safe).at(-1)).toBe('marker.safe');
    const filler = world.hexes.find((h) => h.role === 'filler' && !h.detailId.match(/hexdetail\.(2\.3|2\.6|4\.2|4\.6)$/))!;
    expect(markerKeys(filler)).toEqual([]);
  });
});
