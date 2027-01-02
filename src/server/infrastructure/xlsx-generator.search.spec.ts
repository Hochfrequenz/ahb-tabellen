import * as XLSX from 'xlsx';
import { XlsxGeneratorService } from './xlsx-generator.service';

describe('XlsxGeneratorService.generateSearchXlsx', () => {
  const generator = new XlsxGeneratorService();
  const item = {
    format_version: 'FV2604',
    format: 'UTILMD',
    pruefidentifikator: '55001',
    description: '=HYPERLINK("http://example.org")',
    segmentgroup_key: null,
    segment_code: '+SEG',
    data_element: 'D_0062',
    qualifier: '-1',
    line_ahb_status: '@Muss',
    line_name: '007',
    bedingung: '[1] Änderung',
    direction: '[{"sender": "LF", "empfaenger": "NB"}, {"sender": "NB", "empfaenger": "LF"}]',
  };
  const read = (buffer: Buffer) => XLSX.read(buffer, { type: 'buffer', cellFormula: true });
  const rows = (sheet: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });

  it('writes the columns of the result list, in its order', () => {
    const book = read(generator.generateSearchXlsx([item], 1));

    expect(book.SheetNames).toEqual(['Treffer']);
    expect(rows(book.Sheets['Treffer'])).toEqual([
      [
        'Formatversion',
        'Format',
        'Prüfidentifikator',
        'Beschreibung',
        'Segmentgruppe',
        'Segmentcode',
        'Datenelement',
        'Qualifier',
        'AHB-Status',
        'Zeilenname',
        'Bedingung',
        'Richtung',
      ],
      [
        'FV2604',
        'UTILMD',
        '55001',
        item.description,
        '',
        '+SEG',
        '0062',
        '-1',
        '@Muss',
        '007',
        '[1] Änderung',
        'LF → NB\nNB → LF',
      ],
    ]);
  });

  it('keeps every value a text cell, never a formula', () => {
    const sheet = read(generator.generateSearchXlsx([item], 1)).Sheets['Treffer'];

    for (const [address, cell] of Object.entries(sheet)) {
      if (address.startsWith('!')) continue;
      expect([address, cell.t, cell.f]).toEqual([address, 's', undefined]);
    }
  });

  it('keeps a direction it cannot read as it is', () => {
    const book = read(generator.generateSearchXlsx([{ ...item, direction: 'kaputt' }], 1));

    expect(rows(book.Sheets['Treffer'])[1][11]).toBe('kaputt');
  });

  it('writes a line break of the database as one Excel knows', () => {
    const book = read(
      generator.generateSearchXlsx([{ ...item, line_ahb_status: 'M [268]\r\nS [166]' }], 1)
    );

    expect(rows(book.Sheets['Treffer'])[1][8]).toBe('M [268]\nS [166]');
  });

  it('says on a first sheet of its own when hits are missing', () => {
    const book = read(generator.generateSearchXlsx([item, item], 57000));

    expect(book.SheetNames).toEqual(['Hinweis', 'Treffer']);
    expect(rows(book.Sheets['Hinweis'])[0][0]).toBe(
      'Unvollständig: Diese Datei enthält nur die ersten 2 von 57000 Treffern. ' +
        'Grenzen Sie die Suche ein, um alle zu exportieren.'
    );
    expect(rows(book.Sheets['Treffer'])).toHaveLength(3);
  });
});
