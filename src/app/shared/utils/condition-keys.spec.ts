import { ahbSearchQueryForKey, conditionKeyKind, splitConditionKeys } from './condition-keys';

describe('splitConditionKeys', () => {
  it('splits at keys and keeps every character', () => {
    const text = '[931] Format: ZZZ = +00, siehe [2P] und [UB12], nicht [x] oder [1P0..1]';
    const parts = splitConditionKeys(text);
    expect(parts.map(p => p.text).join('')).toBe(text);
    expect(parts.filter(p => p.key).map(p => p.key)).toEqual(['931', '2P', 'UB12']);
    expect(parts[0]).toEqual({ text: '[931]', key: '931' });
    expect(parts[1]).toEqual({ text: ' Format: ZZZ = +00, siehe ' });
  });

  it('returns one plain part for a text without keys and none for an empty text', () => {
    expect(splitConditionKeys('Muss')).toEqual([{ text: 'Muss' }]);
    expect(splitConditionKeys('')).toEqual([]);
  });

  it('does not match a cardinality, lowercase or empty brackets', () => {
    expect(splitConditionKeys('[2P0..1] [ub1] [] [P]').every(p => !p.key)).toBe(true);
  });

  it('can be run twice on the same text (no state in the pattern)', () => {
    expect(splitConditionKeys('[1]')).toEqual(splitConditionKeys('[1]'));
  });
});

describe('conditionKeyKind', () => {
  it.each([
    ['931', 'condition'],
    ['2P', 'package'],
    ['UB1', 'ub'],
  ])('%s is a %s', (key, kind) => expect(conditionKeyKind(key)).toBe(kind));
});

describe('ahbSearchQueryForKey', () => {
  it('escapes the brackets, because ?query= is a regular expression', () => {
    expect(ahbSearchQueryForKey('931')).toBe('\\[931\\]');
    expect(new RegExp(ahbSearchQueryForKey('931')).test('Muss [931]')).toBe(true);
    expect(new RegExp(ahbSearchQueryForKey('931')).test('9')).toBe(false);
  });
});
