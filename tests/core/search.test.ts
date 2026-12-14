import { describe, expect, it } from 'vitest';
import { searchEntities } from '../../src/core/search';
import type { Entity } from '../../src/core/types';

const e = (id: string, name: string, aliases: string[] = []): Entity => ({
  id, name, aliases, category: 'person', description: '', hub: false,
});
const all = [e('Q1', 'Cristiano Ronaldo', ['CR7']), e('Q2', 'Portugal'), e('Q3', 'European Space Agency', ['ESA']), e('Q4', 'Zinedine Zidane')];

describe('searchEntities', () => {
  it('ranks prefix over word-start over substring', () => {
    expect(searchEntities(all, 'por').map((x) => x.name)).toEqual(['Portugal']);
    expect(searchEntities(all, 'ron')[0]!.name).toBe('Cristiano Ronaldo');
  });
  it('matches aliases, ignoring case and accents', () => {
    expect(searchEntities(all, 'esa')[0]!.name).toBe('European Space Agency');
    expect(searchEntities(all, 'cr7')[0]!.name).toBe('Cristiano Ronaldo');
    expect(searchEntities([e('Q5', 'Barça')], 'barca')).toHaveLength(1);
  });
  it('returns nothing for an empty query', () => {
    expect(searchEntities(all, '  ')).toEqual([]);
  });
});

describe('searchEntities ranking', () => {
  const us = e('Q30', 'United States', ['USA', 'America']);
  const mexico = e('Q96', 'Mexico', ['United States of Mexico', 'United Mexican States']);
  const jupiter = e('Q319', 'Jupiter');
  const jupiterGod = e('Q12', 'Jupiter (god)', ['Jupiter']);

  it("prefers an entity's own name over another entity's alias", () => {
    expect(searchEntities([mexico, us], 'United States')[0]!.name).toBe('United States');
    expect(searchEntities([mexico, us], 'united')[0]!.name).toBe('United States');
  });

  it('still finds entities by alias', () => {
    expect(searchEntities([mexico, us], 'usa')[0]!.name).toBe('United States');
  });

  it('puts the exact name before a longer name with the same prefix', () => {
    expect(searchEntities([jupiterGod, jupiter], 'jupiter').map((x) => x.name)).toEqual(['Jupiter', 'Jupiter (god)']);
  });
});
