import * as XLSX from 'xlsx';
import { Ahb } from '../../app/core/api/models';
import { XlsxGeneratorService } from './xlsx-generator.service';

/** The XML of all sheets as written; a reader would turn `_x000d_` back into a line break. */
const sheetXml = (file: Buffer): string => {
  const zip = XLSX.CFB.read(file, { type: 'buffer' });
  return (zip.FullPaths as string[])
    .map((path, i) => ({ path, content: zip.FileIndex[i].content }))
    .filter(entry => /xl\/worksheets\/[^/]+\.xml$/.test(entry.path))
    .map(entry => Buffer.from(entry.content).toString('utf8'))
    .join('');
};

/** CR LF, a CR without LF and a plain LF. */
const text = 'a\r\nb\rc\nd';

describe('XlsxGeneratorService line breaks', () => {
  const generator = new XlsxGeneratorService();

  it('writes every line break of an AHB as a plain line feed', () => {
    const line = {
      segment_group_key: text,
      section_name: text,
      segment_code: text,
      data_element: text,
      value_pool_entry: text,
      name: text,
      ahb_expression: text,
      conditions: text,
    };

    const xml = sheetXml(generator.generateXlsx({ lines: [line] } as unknown as Ahb));

    expect(xml).not.toContain('_x000d_');
    expect(xml.split('>a\nb\nc\nd<')).toHaveLength(9);
  });

  it('does the same for the hits of a search', () => {
    const item = {
      format_version: 'FV2604',
      format: 'UTILMD',
      pruefidentifikator: '55001',
      line_ahb_status: text,
      direction: JSON.stringify([{ sender: text, empfaenger: 'NB' }]),
    };

    const xml = sheetXml(generator.generateSearchXlsx([item], 2));

    expect(xml).not.toContain('_x000d_');
    expect(xml).toContain('>a\nb\nc\nd<');
    expect(xml).toContain('>a\nb\nc\nd → NB<');
  });
});
