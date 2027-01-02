import * as XLSX from 'xlsx';
import { Ahb } from '../../app/core/api/models';
import type { SearchResultItem } from '../repository/ahb';

/** Columns of the search export: those of the result list, in its order and with its names. */
const SEARCH_COLUMNS: [keyof SearchResultItem, string, number][] = [
  ['format_version', 'Formatversion', 14],
  ['format', 'Format', 10],
  ['pruefidentifikator', 'Prüfidentifikator', 18],
  ['description', 'Beschreibung', 50],
  ['segmentgroup_key', 'Segmentgruppe', 15],
  ['segment_code', 'Segmentcode', 13],
  ['data_element', 'Datenelement', 13],
  ['qualifier', 'Qualifier', 12],
  ['line_ahb_status', 'AHB-Status', 25],
  ['line_name', 'Zeilenname', 50],
  ['bedingung', 'Bedingung', 118],
  ['direction', 'Richtung', 25],
];

/**
 * A sheet of texts with plain line breaks: the library writes a CR, as the database has it, as
 * `_x000d_`. Every text sheet of an XLSX is made here.
 */
function textSheet(rows: string[][]): XLSX.WorkSheet {
  return XLSX.utils.aoa_to_sheet(rows.map(row => row.map(text => text.replace(/\r\n?/g, '\n'))));
}

export class XlsxGeneratorService {
  /**
   * The hits of a search. `total` is the number of all hits; if `items` are fewer, a first sheet
   * says so. All values are written as text, so leading zeros stay and nothing becomes a formula.
   */
  public generateSearchXlsx(items: SearchResultItem[], total: number): Buffer {
    const workbook = XLSX.utils.book_new();

    if (items.length < total) {
      const note = textSheet([
        [
          `Unvollständig: Diese Datei enthält nur die ersten ${items.length} von ${total} ` +
            'Treffern. Grenzen Sie die Suche ein, um alle zu exportieren.',
        ],
      ]);
      note['!cols'] = [{ wch: 120 }];
      XLSX.utils.book_append_sheet(workbook, note, 'Hinweis');
    }

    const sheet = textSheet([
      SEARCH_COLUMNS.map(([, title]) => title),
      ...items.map(item => SEARCH_COLUMNS.map(([field]) => this.searchCell(field, item[field]))),
    ]);
    sheet['!cols'] = SEARCH_COLUMNS.map(([, , width]) => ({ wch: width }));
    XLSX.utils.book_append_sheet(workbook, sheet, 'Treffer');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
  }

  /** A value as the result list shows it, with an empty cell for a missing one. */
  private searchCell(field: keyof SearchResultItem, value: string | null | undefined): string {
    if (!value) return '';
    if (field === 'data_element') return value.replace(/^D_/, '');
    if (field !== 'direction') return value;
    try {
      const directions: { sender: string; empfaenger: string }[] = JSON.parse(value);
      return directions.map(d => `${d.sender} → ${d.empfaenger}`).join('\n');
    } catch {
      return value;
    }
  }

  public generateXlsx(ahb: Ahb): Buffer {
    // Create a new workbook
    const workbook = XLSX.utils.book_new();

    // Create the main data sheet
    const mainSheetData = this.prepareMainSheetData(ahb);
    const mainSheet = textSheet(mainSheetData);

    // Set column widths
    const columnWidths = {
      A: 14, // Segmentgruppe
      B: 29, // Segmentname
      C: 10, // Segment
      D: 12, // Datenelement
      E: 12, // Qualifier
      F: 69, // Name
      G: 25, // Pflichtfeld-Kennzeichen
      H: 118, // Bedingung / Hinweis / Format
    };

    mainSheet['!cols'] = Object.values(columnWidths).map(width => ({ wch: width }));

    XLSX.utils.book_append_sheet(workbook, mainSheet, 'AHB');

    // Generate the Excel file as a buffer
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  /**
   * Same rows as the XLSX. Semicolon separated UTF-8 with BOM, so that a German Excel opens it
   * with columns and umlauts intact.
   */
  public generateCsv(ahb: Ahb): Buffer {
    const sheet = XLSX.utils.aoa_to_sheet(this.prepareMainSheetData(ahb));
    return Buffer.from('\uFEFF' + XLSX.utils.sheet_to_csv(sheet, { FS: ';' }), 'utf8');
  }

  private prepareMainSheetData(ahb: Ahb): string[][] {
    // Header row
    const headers = [
      'Segmentgruppe',
      'Segmentname',
      'Segment',
      'Datenelement',
      'Qualifier',
      'Name',
      'Pflichtfeld-Kennzeichen',
      'Bedingung / Hinweis / Format',
    ];

    // Data rows
    const rows = ahb.lines.map(line => [
      line.segment_group_key || '',
      line.section_name || '',
      line.segment_code || '',
      line.data_element || '',
      line.value_pool_entry || '',
      line.name || '',
      line.ahb_expression || '', // This maps to Pflichtfeld-Kennzeichen
      line.conditions || '', // This maps to Bedingung / Hinweis / Format
    ]);

    return [headers, ...rows];
  }
}
