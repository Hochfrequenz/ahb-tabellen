import { closeGroups, isRepeatHeader, memberPrefix } from './segment-group-paths';

describe('segment group paths', () => {
  it('ignores the repetition of a header for membership', () => {
    expect(memberPrefix('SG29>#2')).toBe('SG29>');
    expect(memberPrefix('SG4>SG8+Z79>')).toBe('SG4>SG8+Z79>');
    expect(isRepeatHeader('SG29>#2')).toBe(true);
    expect(isRepeatHeader('SG4>SG8+Z79>')).toBe(false);
  });

  const close = (open: string[], idPath: string, isHeader: boolean): string[] => {
    const stack = [...open];
    closeGroups(stack, g => g, idPath, isHeader);
    return stack;
  };

  it('keeps the groups a row lies in and closes the others', () => {
    expect(close(['SG4>', 'SG4>SG8+Z79>'], 'SG4>SG8+Z79>SEQ>', false)).toEqual([
      'SG4>',
      'SG4>SG8+Z79>',
    ]);
    expect(close(['SG4>', 'SG4>SG8+Z79>'], 'SG4>SG8+ZH0>SEQ>', false)).toEqual(['SG4>']);
    expect(close(['SG4>'], 'UNT>', false)).toEqual([]);
  });

  it('closes the previous repeat of a group at its next header', () => {
    expect(close(['SG29>'], 'SG29>#2', true)).toEqual([]);
    // A row with the same path stays inside.
    expect(close(['SG29>'], 'SG29>LIN>', false)).toEqual(['SG29>']);
  });
});
