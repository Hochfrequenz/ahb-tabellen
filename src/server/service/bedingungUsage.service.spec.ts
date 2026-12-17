import BedingungUsageService, {
  extractConditionText,
  normalizeBedingung,
} from './bedingungUsage.service';
import BedingungUsageRepository, { BedingungUsageRow } from '../repository/bedingungUsage';
import { ValidationError } from '../infrastructure/errors';

function row(over: Partial<BedingungUsageRow>): BedingungUsageRow {
  return {
    pruefidentifikator: '11001',
    description: 'Anmeldung',
    sort_path: '0001',
    segmentgroup_key: 'SG4',
    segment_code: 'STS',
    data_element: '9013',
    qualifier: null,
    line_name: 'Name',
    line_ahb_status: 'Muss [931]',
    via: null,
    ...over,
  };
}

describe('normalizeBedingung', () => {
  it.each([
    ['931', '931'],
    ['[931]', '931'],
    [' [ 931 ] ', '931'],
    ['ub1', 'UB1'],
    ['[ub1]', 'UB1'],
    ['2p', '2P'],
    ['[1P0..1]', '1P'],
    ['[12p0..n]', '12P'],
    ['[ 2P1..5 ]', '2P'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeBedingung(input)).toBe(expected);
  });

  it.each(['', '  ', '[]', ' [ ] '])('rejects %j as empty', input => {
    expect(() => normalizeBedingung(input)).toThrow(ValidationError);
  });

  it.each(['[931] ∧ [932]', 'Muss [931]', 'UB', 'P1', '1P0..', 'X', '931a'])(
    'rejects %j, which is no single condition key',
    input => {
      expect(() => normalizeBedingung(input)).toThrow(ValidationError);
    }
  );
});

describe('BedingungUsageService', () => {
  let repository: jest.Mocked<BedingungUsageRepository>;
  let service: BedingungUsageService;

  beforeEach(() => {
    repository = { findUsages: jest.fn() } as unknown as jest.Mocked<BedingungUsageRepository>;
    service = new BedingungUsageService(repository);
  });

  it('normalizes input and applies the default limit', async () => {
    repository.findUsages.mockResolvedValue({ totalLines: 0, rows: [] });
    const result = await service.searchBedingungUsage({
      formatVersion: 'FV2610',
      bedingung: ' [ ub1 ] ',
      format: 'utilmd',
    });
    expect(repository.findUsages).toHaveBeenCalledWith({
      formatVersion: 'FV2610',
      conditionKey: 'UB1',
      format: 'UTILMD',
      pruefi: undefined,
      limit: 200,
    });
    expect(result).toEqual({
      formatVersion: 'FV2610',
      bedingung: 'UB1',
      totalLines: 0,
      returnedLines: 0,
      truncated: false,
      pruefis: [],
    });
  });

  it('rejects invalid format version, pruefi and limit', async () => {
    await expect(
      service.searchBedingungUsage({ formatVersion: 'FV9999', bedingung: '1' })
    ).rejects.toThrow(ValidationError);
    await expect(
      service.searchBedingungUsage({ formatVersion: 'FV2610', bedingung: '1', pruefi: '12' })
    ).rejects.toThrow(ValidationError);
    await expect(
      service.searchBedingungUsage({ formatVersion: 'FV2610', bedingung: '1', limit: 0 })
    ).rejects.toThrow(ValidationError);
    await expect(
      service.searchBedingungUsage({ formatVersion: 'FV2610', bedingung: '[]' })
    ).rejects.toThrow(ValidationError);
    expect(repository.findUsages).not.toHaveBeenCalled();
  });

  it.each(['toString', 'UTILMDX', 'FOO'])('rejects unknown format %j', async format => {
    await expect(
      service.searchBedingungUsage({ formatVersion: 'FV2610', bedingung: '931', format })
    ).rejects.toThrow(ValidationError);
    expect(repository.findUsages).not.toHaveBeenCalled();
  });

  it.each([
    ['utilmds', 'UTILMDS'],
    [' mscons ', 'MSCONS'],
  ])('accepts known format %j as %j', async (format, expected) => {
    repository.findUsages.mockResolvedValue({ totalLines: 0, rows: [] });
    await service.searchBedingungUsage({ formatVersion: 'FV2610', bedingung: '931', format });
    expect(repository.findUsages).toHaveBeenCalledWith(
      expect.objectContaining({ format: expected })
    );
  });

  it('keeps repeated, otherwise identical lines apart by sortPath', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 2,
      rows: [row({ sort_path: '0001-0001' }), row({ sort_path: '0001-0002' })],
    });
    const result = await service.searchBedingungUsage({
      formatVersion: 'FV2610',
      bedingung: '931',
    });
    expect(result.pruefis[0].lines.map(l => l.sortPath)).toEqual(['0001-0001', '0001-0002']);
  });

  it('merges direct and via rows of one line, null first, and groups by pruefi', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 3,
      rows: [
        row({ sort_path: '0001', via: 'UB1' }),
        row({ sort_path: '0001', via: null }),
        row({ sort_path: '0002', via: '2P' }),
        row({ pruefidentifikator: '11002', description: 'B', sort_path: '0001', via: null }),
      ],
    });
    const result = await service.searchBedingungUsage({
      formatVersion: 'FV2610',
      bedingung: '931',
    });
    expect(result.totalLines).toBe(3);
    expect(result.returnedLines).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.pruefis).toHaveLength(2);
    expect(result.pruefis[0].pruefidentifikator).toBe('11001');
    expect(result.pruefis[0].lines).toEqual([
      {
        segmentgroupKey: 'SG4',
        segmentCode: 'STS',
        dataElement: '9013',
        qualifier: null,
        lineName: 'Name',
        lineAhbStatus: 'Muss [931]',
        sortPath: '0001',
        via: [null, 'UB1'],
      },
      expect.objectContaining({ via: ['2P'] }),
    ]);
    expect(result.pruefis[1].lines).toHaveLength(1);
  });

  it('reports truncation when the total exceeds the returned lines', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 5,
      rows: [row({ sort_path: '1' }), row({ sort_path: '2' })],
    });
    const result = await service.searchBedingungUsage({
      formatVersion: 'FV2610',
      bedingung: '931',
      limit: 2,
    });
    expect(result).toMatchObject({ totalLines: 5, returnedLines: 2, truncated: true });
  });
});

describe('extractConditionText', () => {
  const nodeTexts =
    '[494] Das Datum, siehe [931]\n[931] Format: ZZZ = +00\n[9310] anderer Text\n[UB1] ([931] ∧ [932] [490])';
  it('takes the entry that starts with the key and strips the token', () => {
    expect(extractConditionText(nodeTexts, '931')).toBe('Format: ZZZ = +00');
    expect(extractConditionText(nodeTexts, 'UB1')).toBe('([931] ∧ [932] [490])');
  });
  it('does not cut at keys inside a text', () => {
    expect(extractConditionText(nodeTexts, '494')).toBe('Das Datum, siehe [931]');
  });
  it('returns undefined when no entry starts with the key', () => {
    expect(extractConditionText(nodeTexts, '93')).toBeUndefined();
    expect(extractConditionText(nodeTexts, '2P')).toBeUndefined();
  });
});

describe('BedingungUsageService.searchBedingungUsagePage', () => {
  let repository: jest.Mocked<BedingungUsageRepository>;
  let service: BedingungUsageService;

  beforeEach(() => {
    repository = {
      findUsages: jest.fn(),
      findConditionTexts: jest.fn().mockResolvedValue(new Map()),
      findGeneralTexts: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<BedingungUsageRepository>;
    service = new BedingungUsageService(repository);
  });

  const input = { formatVersion: 'FV2610', format: 'UTILMD', bedingung: '931' };

  /** `count` Prüfidentifikatoren with two lines each. */
  function manyPruefis(count: number): BedingungUsageRow[] {
    return Array.from({ length: count }, (_, i) => String(11001 + i)).flatMap(
      pruefidentifikator => [
        row({ pruefidentifikator, sort_path: '0001' }),
        row({ pruefidentifikator, sort_path: '0002' }),
      ]
    );
  }

  it('queries without a line limit and without the pruefi filter by default', async () => {
    repository.findUsages.mockResolvedValue({ totalLines: 0, rows: [] });
    const result = await service.searchBedingungUsagePage({ ...input, bedingung: ' [931] ' });
    expect(repository.findUsages).toHaveBeenCalledWith({
      formatVersion: 'FV2610',
      conditionKey: '931',
      format: 'UTILMD',
      pruefi: undefined,
    });
    expect(repository.findConditionTexts).not.toHaveBeenCalled();
    expect(result).toEqual({
      formatVersion: 'FV2610',
      bedingung: '931',
      page: 1,
      pageSize: 20,
      totalPruefis: 0,
      totalLines: 0,
      texts: [],
      generalTexts: [],
      pruefis: [],
    });
    // An unknown or unused key gets no text lookup at all.
    expect(repository.findGeneralTexts).not.toHaveBeenCalled();
  });

  it('slices Prüfidentifikatoren per page and counts the whole result', async () => {
    repository.findUsages.mockResolvedValue({ totalLines: 50, rows: manyPruefis(25) });
    const first = await service.searchBedingungUsagePage(input);
    expect(first.totalPruefis).toBe(25);
    expect(first.totalLines).toBe(50);
    expect(first.pruefis).toHaveLength(20);
    expect(first.pruefis[0]).toMatchObject({ pruefidentifikator: '11001', lineCount: 2 });
    const second = await service.searchBedingungUsagePage({ ...input, page: 2 });
    expect(second.pruefis.map(p => p.pruefidentifikator)).toEqual([
      '11021',
      '11022',
      '11023',
      '11024',
      '11025',
    ]);
    const small = await service.searchBedingungUsagePage({ ...input, page: 3, pageSize: 10 });
    expect(small.pruefis).toHaveLength(5);
  });

  it.each([10001, 1e9, Number.MAX_SAFE_INTEGER])(
    'answers page %d, far past the end, with 200, the right totals and an empty list',
    async page => {
      repository.findUsages.mockResolvedValue({ totalLines: 50, rows: manyPruefis(25) });
      const result = await service.searchBedingungUsagePage({ ...input, page, pageSize: 100 });
      expect(result).toMatchObject({ page, totalPruefis: 25, totalLines: 50, pruefis: [] });
    }
  );

  it('answers a page beyond the last with an empty list', async () => {
    repository.findUsages.mockResolvedValue({ totalLines: 2, rows: manyPruefis(1) });
    const result = await service.searchBedingungUsagePage({ ...input, page: 9 });
    expect(result).toMatchObject({ page: 9, totalPruefis: 1, totalLines: 2, pruefis: [] });
  });

  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { pageSize: 0 },
    { pageSize: 101 },
    { pageSize: 2.5 },
    { pruefi: '12' },
    { format: 'FOO' },
    { format: 'toString' },
    { bedingung: '[931] ∧ [932]' },
    { formatVersion: 'FV9999' },
  ])('rejects %j with a ValidationError', async over => {
    await expect(service.searchBedingungUsagePage({ ...input, ...over })).rejects.toThrow(
      ValidationError
    );
    expect(repository.findUsages).not.toHaveBeenCalled();
  });

  it('accepts a detailed format and reads the texts with the plain format', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 1,
      rows: [row({ pruefidentifikator: '55001', line_ahb_status: 'X [931]' })],
    });
    repository.findConditionTexts.mockResolvedValue(new Map([['X [931]', '[931] Text']]));
    const result = await service.searchBedingungUsagePage({ ...input, format: 'utilmds' });
    expect(repository.findUsages).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'UTILMDS' })
    );
    expect(repository.findConditionTexts).toHaveBeenCalledWith({
      formatVersion: 'FV2610',
      plainFormat: 'UTILMD',
      expressions: ['X [931]'],
    });
    expect(result.texts).toEqual([{ text: 'Text', pruefidentifikatoren: ['55001'] }]);
  });

  it('lists one entry per distinct text with its Prüfidentifikatoren, over all pages', async () => {
    const rows = manyPruefis(25).map(r => ({
      ...r,
      line_ahb_status: r.pruefidentifikator >= '11024' ? 'Soll [84]' : 'Muss [84]',
    }));
    repository.findUsages.mockResolvedValue({ totalLines: 50, rows });
    repository.findConditionTexts.mockResolvedValue(
      new Map([
        ['Muss [84]', '[1] x\n[84] Text eins'],
        ['Soll [84]', '[84] Text zwei'],
      ])
    );
    const result = await service.searchBedingungUsagePage({ ...input, bedingung: '84' });
    expect(repository.findConditionTexts).toHaveBeenCalledTimes(1);
    expect(result.texts).toHaveLength(2);
    expect(result.texts[0].text).toBe('Text eins');
    expect(result.texts[0].pruefidentifikatoren).toHaveLength(23);
    expect(result.texts[1]).toEqual({
      text: 'Text zwei',
      pruefidentifikatoren: ['11024', '11025'],
    });
    expect(result.pruefis).toHaveLength(20);
  });

  it('takes texts only from lines that use the key directly', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 2,
      rows: [
        row({ sort_path: '1', via: 'UB1', line_ahb_status: 'X [UB1]' }),
        row({ sort_path: '2', via: null, line_ahb_status: 'Muss [931]' }),
      ],
    });
    repository.findConditionTexts.mockResolvedValue(new Map([['Muss [931]', '[931] Text']]));
    const result = await service.searchBedingungUsagePage(input);
    expect(repository.findConditionTexts).toHaveBeenCalledWith(
      expect.objectContaining({ expressions: ['Muss [931]'] })
    );
    expect(result.texts).toEqual([{ text: 'Text', pruefidentifikatoren: ['11001'] }]);
  });

  it('falls back to the general text for a key reached only through a UB condition (932)', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 1,
      rows: [row({ via: 'UB1', line_ahb_status: 'X [UB1]' })],
    });
    repository.findGeneralTexts.mockResolvedValue(['Format: HHMM = 2200']);
    const result = await service.searchBedingungUsagePage({ ...input, bedingung: '932' });
    expect(repository.findGeneralTexts).toHaveBeenCalledWith({
      formatVersion: 'FV2610',
      plainFormat: 'UTILMD',
      conditionKey: '932',
    });
    expect(result.texts).toEqual([]);
    expect(result.generalTexts).toEqual(['Format: HHMM = 2200']);
  });

  it('has no general text where the tables hold none (1P in FV2410)', async () => {
    repository.findUsages.mockResolvedValue({ totalLines: 1, rows: [row({ via: null })] });
    repository.findConditionTexts.mockResolvedValue(new Map([['Muss [1P0..1]', '[1P] ']]));
    const result = await service.searchBedingungUsagePage({
      ...input,
      formatVersion: 'FV2410',
      bedingung: '1P',
    });
    expect(result.texts).toEqual([]);
    expect(result.generalTexts).toEqual([]);
  });

  it('does not look up a general text when a line carries the text (931, 84)', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 1,
      rows: [row({ line_ahb_status: 'Muss [931]' })],
    });
    repository.findConditionTexts.mockResolvedValue(new Map([['Muss [931]', '[931] Text']]));
    const result = await service.searchBedingungUsagePage(input);
    expect(result.generalTexts).toEqual([]);
    expect(repository.findGeneralTexts).not.toHaveBeenCalled();
  });

  it('orders the texts by their first Prüfidentifikator', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 2,
      rows: [
        row({ pruefidentifikator: '11001', line_ahb_status: 'B [84]' }),
        row({ pruefidentifikator: '11002', line_ahb_status: 'A [84]' }),
      ],
    });
    repository.findConditionTexts.mockResolvedValue(
      new Map([
        ['B [84]', '[84] Zzz'],
        ['A [84]', '[84] Aaa'],
      ])
    );
    const result = await service.searchBedingungUsagePage({ ...input, bedingung: '84' });
    expect(result.texts.map(t => t.text)).toEqual(['Zzz', 'Aaa']);
  });

  it.each([
    { page: Number.MAX_SAFE_INTEGER + 1 },
    { page: 1e21 },
    { page: Infinity },
    { page: NaN },
    { bedingung: '1'.repeat(13) },
  ])('rejects absurd input %j', async over => {
    await expect(service.searchBedingungUsagePage({ ...input, ...over })).rejects.toThrow(
      ValidationError
    );
  });

  it('has no text for a key reached only through a package', async () => {
    repository.findUsages.mockResolvedValue({
      totalLines: 1,
      rows: [row({ via: '2P', line_ahb_status: 'X [2P0..1]' })],
    });
    const result = await service.searchBedingungUsagePage(input);
    expect(result.texts).toEqual([]);
    expect(repository.findConditionTexts).not.toHaveBeenCalled();
    expect(result.pruefis).toHaveLength(1);
  });
});
