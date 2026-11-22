import { describe, expect, it } from 'vitest';
import { instantiatePregen } from '../data/pregens';
import { MOUSE_SCHEMA, migrateMouse, parseFile, toFile } from './migrations';

describe('файл мишеняти', () => {
  it('експорт і імпорт дають те саме мишеня', () => {
    const { mouse, hirelings } = instantiatePregen('archer');
    const back = parseFile(JSON.stringify(toFile(mouse, hirelings)));
    expect(back.mouse).toEqual(mouse);
  });

  it('чужий JSON відхиляється зрозумілою помилкою', () => {
    expect(() => parseFile('{"hello":1}')).toThrow(/не файл мишеняти/);
    expect(() => parseFile('не json')).toThrow(/JSON/);
  });

  it('новіша версія формату не відкривається мовчки', () => {
    expect(() => migrateMouse({}, MOUSE_SCHEMA + 1)).toThrow(/новішою версією/);
  });
});
