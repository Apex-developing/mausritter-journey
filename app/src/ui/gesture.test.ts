import { describe, expect, it } from 'vitest';
import { decideGesture } from './gesture';

describe('decideGesture', () => {
  it('короткий дотик без руху — tap', () => {
    expect(decideGesture('up', 120, 2, 'touch')).toBe('tap');
  });
  it('довге утримання без руху — menu', () => {
    expect(decideGesture('timer', 450, 0, 'touch')).toBe('menu');
  });
  it('палець ковзнув одразу — не перетягування', () => {
    expect(decideGesture('move', 60, 30, 'touch')).toBe('cancel');
  });
  it('затримав і повів — drag', () => {
    expect(decideGesture('move', 250, 30, 'touch')).toBe('drag');
  });
  it('мишею — перетягування без затримки', () => {
    expect(decideGesture('move', 10, 12, 'mouse')).toBe('drag');
  });
  it('дрібне тремтіння пальця не скасовує жест', () => {
    expect(decideGesture('move', 100, 4, 'touch')).toBe('pending');
  });
});
