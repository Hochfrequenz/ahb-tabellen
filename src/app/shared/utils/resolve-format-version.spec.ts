import { getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';
import { resolveFormatVersion } from '../../../server/service/validation';
import { resolveFormatVersionParam } from './resolve-format-version';

describe('resolveFormatVersionParam', () => {
  it('resolves current, whatever the case', () => {
    expect(resolveFormatVersionParam('current')).toBe(getCurrentEdifactFormatVersion());
    expect(resolveFormatVersionParam('CURRENT')).toBe(getCurrentEdifactFormatVersion());
  });

  it.each([
    ['2023-11-01', 'FV2310'],
    ['2024-10-01', 'FV2410'],
    ['2025-06-05', 'FV2410'],
    ['2025-06-06', 'FV2504'],
  ])('resolves %s to %s, as the API does', (date, expected) => {
    expect(resolveFormatVersionParam(date)).toBe(expected);
    expect(resolveFormatVersion(date)).toBe(expected);
  });

  it.each([
    'FV2310',
    'FV9999',
    '2025-13-40',
    '2025-02-30',
    '2025-6-6',
    '0023-11-01',
    '0000-11-01',
    '',
  ])('returns "%s" unchanged', value => {
    expect(resolveFormatVersionParam(value)).toBe(value);
  });
});
