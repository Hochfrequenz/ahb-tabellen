import { HighlightPartsPipe } from './highlight-parts.pipe';

describe('HighlightPartsPipe', () => {
  /** The value with its matches in angle brackets. */
  const mark = (value: string, query: string) =>
    new HighlightPartsPipe()
      .transform(value, query)
      .map(part => (part.match ? `<${part.text}>` : part.text))
      .join('');

  it.each([
    ['', 'Abc', 'Abc'],
    ['   ', 'Abc', 'Abc'],
    ['bc', 'aBcd', 'a<Bc>d'],
    [' bc ', 'aBcd', 'a<Bc>d'],
    ['1', '11011', '<1><1>0<1><1>'],
    ['änder', 'Änderung der Änderung', '<Änder>ung der <Änder>ung'],
    ['ÄNDER', 'änderung', '<änder>ung'],
    ['a.b', 'axb a.b', 'axb <a.b>'],
    ['[1]', 'Muss [1] U [2]', 'Muss <[1]> U [2]'],
    ['x', 'Abc', 'Abc'],
    ['x', '', ''],
  ])('marks "%s" in "%s"', (query, value, expected) => {
    expect(mark(value, query)).toBe(expected);
  });

  it.each([
    ['44*', '44001', '<44>001'],
    ['44*', '21044', '21044'],
    ['Konfig*ID', 'Konfigurations-ID', '<Konfig>urations-<ID>'],
    ['Konfig*ID', 'Die Konfigurations-ID', 'Die Konfigurations-ID'],
    ['Konfig*ID', 'Konfiguration', 'Konfiguration'],
    ['*konfig*', 'Konfig und Konfig', '<Konfig> und <Konfig>'],
    ['*produkt', 'Messprodukt', 'Mess<produkt>'],
    ['*a*b', 'b a b', 'b <a> <b>'],
    ['*', 'Abc', 'Abc'],
    ['**', 'Abc', 'Abc'],
  ])('treats * in "%s" as the search does: "%s"', (query, value, expected) => {
    expect(mark(value, query)).toBe(expected);
  });
});
