import * as XLSX from 'xlsx';
import { XlsxGeneratorService } from './xlsx-generator.service';
import { Ahb } from '../../app/core/api/models';

const ahb = {
  meta: {},
  lines: [
    {
      segment_group_key: 'SG2',
      section_name: 'Nachrichten-Empfänger; Übertragung',
      segment_code: 'NAD',
      data_element: '3035',
      value_pool_entry: 'MR',
      name: 'Größe "A"',
      ahb_expression: 'Muss',
      conditions: '[1] erste Zeile\n[2] zweite Zeile',
    },
  ],
} as unknown as Ahb;

const rowsOf = (workbook: XLSX.WorkBook) =>
  XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, {
    header: 1,
    raw: false,
    defval: '',
  });

describe('XlsxGeneratorService.generateCsv', () => {
  const service = new XlsxGeneratorService();

  it('is UTF-8 with BOM and semicolon separated, as a German Excel expects it', () => {
    const csv = service.generateCsv(ahb);
    expect([...csv.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.toString('utf8').split('\n')[0]).toBe(
      '\uFEFFSegmentgruppe;Segmentname;Segment;Datenelement;Qualifier;Name;' +
        'Pflichtfeld-Kennzeichen;Bedingung / Hinweis / Format'
    );
  });

  it('has the same rows as the XLSX, also with separators, quotes and line breaks in cells', () => {
    const text = service.generateCsv(ahb).toString('utf8').slice(1);
    const fromCsv = rowsOf(XLSX.read(text, { type: 'string', FS: ';', raw: true }));
    const fromXlsx = rowsOf(XLSX.read(service.generateXlsx(ahb), { type: 'buffer' }));
    expect(fromCsv).toEqual(fromXlsx);
    expect(fromCsv).toHaveLength(2);
  });
});
