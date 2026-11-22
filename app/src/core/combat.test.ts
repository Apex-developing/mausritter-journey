import { describe, expect, it } from 'vitest';
import { instantiatePregen } from '../data/pregens';
import { applyDamage, enemyAttack, isOver, mouseArmour, mouseFighter, rollAttack, spawnEnemies, weaponOptions, type Fighter } from './combat';
import { addItem } from './mouseOps';
import { createRng } from './rng';

const rat = (): Fighter => spawnEnemies(createRng('rat'), 'creature.rat', 1, 1)[0];

describe('бій', () => {
  it('зграя щурів — к4, кіт — один', () => {
    for (let i = 0; i < 50; i++) {
      const n = spawnEnemies(createRng(`n${i}`), 'creature.rat', 1).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
    }
    expect(spawnEnemies(createRng('c'), 'creature.cat', 1)).toHaveLength(1);
  });

  it('шкода спершу знімає ПЗ, надлишок — СИЛ і перевірку СИЛ', () => {
    const r = applyDamage(createRng('d'), rat(), 5, { attacker: 'x', label: 'меч', rolls: [5] });
    expect(r.hpLoss).toBe(3); // у щура 3 ПЗ, захисту немає
    expect(r.attrLoss).toBe(2);
    expect(r.fighter.str.current).toBe(10);
    expect(r.save).toBeDefined();
    expect(['held', 'critical']).toContain(r.outcome);
  });

  it('захист зменшує шкоду; менше захисту — без шкоди', () => {
    const snake = spawnEnemies(createRng('s'), 'creature.snake', 1)[0]; // захист 2
    expect(applyDamage(createRng('x'), snake, 2, { attacker: 'x', label: '', rolls: [2] }).outcome).toBe('scratch');
    expect(applyDamage(createRng('x'), snake, 5, { attacker: 'x', label: '', rolls: [5] }).hpLoss).toBe(3);
  });

  it('СИЛ до нуля — смерть', () => {
    const r = applyDamage(createRng('k'), rat(), 30, { attacker: 'x', label: '', rolls: [30] });
    expect(r.outcome).toBe('dead');
    expect(r.fighter.state).toBe('dead');
  });

  it('привида звичайна зброя не бере, магічна — так', () => {
    const ghost = spawnEnemies(createRng('g'), 'creature.ghost', 1)[0];
    expect(applyDamage(createRng('x'), ghost, 6, { attacker: 'x', label: '', rolls: [6] }).outcome).toBe('immune');
    expect(applyDamage(createRng('x'), ghost, 6, { attacker: 'x', label: '', rolls: [6], magic: true }).hpLoss).toBe(6);
  });

  it('ослаблена атака — к4, посилена — к12', () => {
    for (let i = 0; i < 100; i++) {
      expect(rollAttack(createRng(`a${i}`), 10, 'impaired').total).toBeLessThanOrEqual(4);
      expect(rollAttack(createRng(`b${i}`), 6, 'enhanced').total).toBeLessThanOrEqual(12);
    }
  });

  it('зброя мишеняти: меч у вільних лапах — к8; без зброї — к4', () => {
    const leader = instantiatePregen('leader').mouse;
    expect(weaponOptions(leader)[0].die).toBe(8); // інша лапа вільна
    expect(weaponOptions({ ...leader, items: [] })[0]).toMatchObject({ uid: null, die: 4 });
    const warrior = instantiatePregen('warrior').mouse; // молот + кинджал у лапах
    expect(weaponOptions(warrior).find((w) => w.label === 'weapon.hammer')?.die).toBe(6);
  });

  it('захист: обладунки на тілі; їжак без обладунків — 1', () => {
    const wizard = instantiatePregen('wizard').mouse; // свинцевий плащ
    expect(mouseArmour(wizard)).toBe(1);
    const leader = instantiatePregen('leader').mouse;
    expect(mouseArmour(leader)).toBe(0);
    expect(mouseArmour({ ...leader, kinId: 'kin.hedgehog' })).toBe(1);
    const armoured = addItem(leader, 'armour.light', 'a', { col: 0, row: 1 });
    expect(mouseArmour({ ...armoured, kinId: 'kin.hedgehog' })).toBe(1); // колючки не складаються з обладунком
  });

  it('ворог атакує мишеня, що стоїть; бій закінчено, коли ворогів немає', () => {
    const party = [mouseFighter(instantiatePregen('leader').mouse)];
    const r = enemyAttack(createRng('e'), rat(), party)!;
    expect(r.target).toBe(party[0].id);
    expect(isOver([{ ...rat(), state: 'fled' }])).toBe(true);
  });
});
