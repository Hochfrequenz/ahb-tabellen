import { hasEbdPruefiMapping } from './ebd-format-versions';

describe('hasEbdPruefiMapping', () => {
  it.each(['FV2510', 'FV2604', 'FV2610'])('is true for %s', fv => {
    expect(hasEbdPruefiMapping(fv)).toBe(true);
  });

  it.each(['FV2310', 'FV2404', 'FV2410', 'FV2504', 'current', '', 'FV25', 'xFV2610', 'FV2610x'])(
    'is false for %j',
    fv => {
      expect(hasEbdPruefiMapping(fv)).toBe(false);
    }
  );
});
