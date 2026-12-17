import BedingungUsageRepository, {
  BedingungUsageRow,
  DETAILED_FORMAT_TO_PLAIN,
} from '../repository/bedingungUsage';
import { ValidationError } from '../infrastructure/errors';
import { assertPruefi, resolveFormatVersion } from './validation';
import { EdifactFormat } from '@hochfrequenz/efoli';

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 1000;

/** Plain (`UTILMD`) and detailed (`UTILMDS`) formats efoli knows about. */
const KNOWN_FORMATS = new Set<string>(Object.values(EdifactFormat));

export interface BedingungUsageInput {
  formatVersion: string;
  bedingung: string;
  format?: string;
  pruefi?: string;
  limit?: number;
}

export interface BedingungUsageLine {
  segmentgroupKey: string | null;
  segmentCode: string | null;
  dataElement: string | null;
  qualifier: string | null;
  lineName: string | null;
  lineAhbStatus: string | null;
  /**
   * Position of the line in the AHB; sorts like the AHB and tells repeated segment groups apart
   * (their lines are otherwise identical).
   */
  sortPath: string;
  /** All ways the line reaches the condition; `null` = direct use. Sorted, `null` first. */
  via: (string | null)[];
}

export interface BedingungUsagePruefi {
  pruefidentifikator: string;
  description: string | null;
  lines: BedingungUsageLine[];
}

export interface BedingungUsageResult {
  formatVersion: string;
  bedingung: string;
  totalLines: number;
  returnedLines: number;
  truncated: boolean;
  pruefis: BedingungUsagePruefi[];
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_KEY_LENGTH = 12;

export interface BedingungUsagePageInput {
  formatVersion: string;
  /** Plain (`UTILMD`) or detailed (`UTILMDS`) format. */
  format: string;
  bedingung: string;
  pruefi?: string;
  /** 1-based; default 1. */
  page?: number;
  /** Prüfidentifikatoren per page; default 20, 1 to 100. */
  pageSize?: number;
}

export interface BedingungUsagePagePruefi extends BedingungUsagePruefi {
  lineCount: number;
}

/** One text of the condition and the Prüfidentifikatoren whose lines carry it. */
export interface BedingungText {
  text: string;
  pruefidentifikatoren: string[];
}

export interface BedingungUsagePageResult {
  formatVersion: string;
  bedingung: string;
  page: number;
  pageSize: number;
  /** Over all pages, after the `pruefi` and format filters. */
  totalPruefis: number;
  totalLines: number;
  /** Over all Prüfidentifikatoren of the result, not only the page; empty if there is none. */
  texts: BedingungText[];
  /**
   * The general text(s) of the key from the AHB's tables, only when `texts` is empty although the
   * key is used (e.g. a key reached only through a UB condition); without attribution.
   */
  generalTexts: string[];
  pruefis: BedingungUsagePagePruefi[];
}

/**
 * The text of condition `key` in `node_texts` of an expression: one entry per line, each
 * starting with `[key]`. Texts may contain other keys, so entries are split on `\n` only.
 */
export function extractConditionText(nodeTexts: string, key: string): string | undefined {
  const token = `[${key}]`;
  for (const entry of nodeTexts.split('\n')) {
    const trimmed = entry.trim();
    if (trimmed === token) return '';
    if (trimmed.startsWith(token) && /\s/.test(trimmed.charAt(token.length))) {
      return trimmed.slice(token.length).trim();
    }
  }
  return undefined;
}

/** Package with a cardinality as written in AHB expressions, e.g. `1P0..1`, `12P0..N`. */
const PACKAGE_WITH_CARDINALITY = /^(\d+P)\d+\.\.(?:\d+|N)$/;
/** The key shapes the condition usages hold: condition `931`, package `1P`, UB condition `UB1`. */
const CONDITION_KEY = /^(?:\d+|\d+P|UB\d+)$/;

/**
 * Normalize a user-supplied condition key: strip whitespace and brackets, uppercase letters and
 * drop a package cardinality (`[ ub1 ]` -> `UB1`, `2p` -> `2P`, `[1P0..1]` -> `1P`).
 * @throws {@link ValidationError} if the result is not a single condition, package or UB key
 *   (e.g. a whole expression like `[931] ∧ [932]`), so it is never answered with "unused".
 */
export function normalizeBedingung(value: string): string {
  const key = value
    .replace(/[\s[\]]/g, '')
    .toUpperCase()
    .replace(PACKAGE_WITH_CARDINALITY, '$1');
  if (key === '') {
    throw new ValidationError(
      'bedingung must not be empty (expected e.g. "931", "[931]" or "UB1").'
    );
  }
  if (!CONDITION_KEY.test(key)) {
    throw new ValidationError(
      `Invalid bedingung: ${value}. Expected one condition key: a condition ("931", "[931]"), ` +
        'a package ("1P", "[1P0..1]") or a UB condition ("UB1"), not a whole expression.'
    );
  }
  return key;
}

function compareVia(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a < b ? -1 : 1;
}

/** "Where is condition X used?" — direct and via packages / UB conditions. */
export default class BedingungUsageService {
  private repository: BedingungUsageRepository;

  constructor(repository?: BedingungUsageRepository) {
    this.repository = repository ?? new BedingungUsageRepository();
  }

  public async searchBedingungUsage(input: BedingungUsageInput): Promise<BedingungUsageResult> {
    const formatVersion = resolveFormatVersion(input.formatVersion);
    const conditionKey = normalizeBedingung(input.bedingung);
    if (input.pruefi !== undefined) {
      assertPruefi(input.pruefi);
    }
    const limit = input.limit ?? DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
    }
    const format = input.format?.trim().toUpperCase() || undefined;
    if (format !== undefined && !KNOWN_FORMATS.has(format)) {
      throw new ValidationError(
        `Invalid format: ${input.format}. Expected an EDIFACT format such as "UTILMD" or "UTILMDS".`
      );
    }

    const { totalLines, rows } = await this.repository.findUsages({
      formatVersion,
      conditionKey,
      format,
      pruefi: input.pruefi,
      limit,
    });

    const pruefis = this.group(rows);
    const returnedLines = pruefis.reduce((sum, p) => sum + p.lines.length, 0);
    return {
      formatVersion,
      bedingung: conditionKey,
      totalLines,
      returnedLines,
      truncated: returnedLines < totalLines,
      pruefis,
    };
  }

  /**
   * One page of "where is condition X used?", grouped per Prüfidentifikator, without a line
   * limit, plus the texts of the condition (from `node_texts`, over the whole result).
   */
  public async searchBedingungUsagePage(
    input: BedingungUsagePageInput
  ): Promise<BedingungUsagePageResult> {
    const formatVersion = resolveFormatVersion(input.formatVersion);
    const conditionKey = normalizeBedingung(input.bedingung);
    if (conditionKey.length > MAX_KEY_LENGTH) {
      throw new ValidationError(`Invalid bedingung: ${conditionKey.slice(0, 20)}… is too long.`);
    }
    if (input.pruefi !== undefined) {
      assertPruefi(input.pruefi);
    }
    const page = input.page ?? 1;
    // Any positive safe integer is a page; one past the end answers an empty list.
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new ValidationError('page must be a positive integer (at most 9007199254740991).');
    }
    const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
      throw new ValidationError(`pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}.`);
    }
    const format = input.format.trim().toUpperCase();
    if (!KNOWN_FORMATS.has(format)) {
      throw new ValidationError(
        `Invalid format: ${input.format}. Expected an EDIFACT format such as "UTILMD" or "UTILMDS".`
      );
    }

    const { totalLines, rows } = await this.repository.findUsages({
      formatVersion,
      conditionKey,
      format,
      pruefi: input.pruefi,
    });
    const all = this.group(rows);
    const plainFormat = Object.prototype.hasOwnProperty.call(DETAILED_FORMAT_TO_PLAIN, format)
      ? DETAILED_FORMAT_TO_PLAIN[format]
      : format;
    const texts = await this.collectTexts(formatVersion, plainFormat, conditionKey, all);
    // A key reached only through a package or UB condition has no line text; the AHB tables hold
    // its general text. An unused (or unknown) key gets no text at all.
    const generalTexts =
      texts.length === 0 && all.length > 0
        ? await this.repository.findGeneralTexts({ formatVersion, plainFormat, conditionKey })
        : [];
    // The page is sliced in memory (no SQL OFFSET); a page past the last is decided before any
    // multiplication, so a huge page number cannot lose precision or cost anything.
    const lastPage = Math.ceil(all.length / pageSize);
    const start = page <= lastPage ? (page - 1) * pageSize : all.length;
    return {
      formatVersion,
      bedingung: conditionKey,
      page,
      pageSize,
      totalPruefis: all.length,
      totalLines,
      texts,
      generalTexts,
      pruefis: all.slice(start, start + pageSize).map(p => ({ ...p, lineCount: p.lines.length })),
    };
  }

  /**
   * The distinct texts of `key` over the lines that use it directly (a key reached only through a
   * package or UB condition has none), each with the Prüfidentifikatoren it applies to.
   */
  private async collectTexts(
    formatVersion: string,
    plainFormat: string,
    key: string,
    pruefis: BedingungUsagePruefi[]
  ): Promise<BedingungText[]> {
    const expressions = new Set<string>();
    for (const p of pruefis) {
      for (const line of p.lines) {
        if (line.via.includes(null) && line.lineAhbStatus) expressions.add(line.lineAhbStatus);
      }
    }
    if (expressions.size === 0) return [];
    const nodeTexts = await this.repository.findConditionTexts({
      formatVersion,
      plainFormat,
      expressions: [...expressions],
    });
    const byText = new Map<string, Set<string>>();
    for (const p of pruefis) {
      for (const line of p.lines) {
        if (!line.via.includes(null) || !line.lineAhbStatus) continue;
        const raw = nodeTexts.get(line.lineAhbStatus);
        const text = raw === undefined ? undefined : extractConditionText(raw, key);
        if (text === undefined || text === '') continue;
        if (!byText.has(text)) byText.set(text, new Set());
        byText.get(text)?.add(p.pruefidentifikator);
      }
    }
    return [...byText.entries()]
      .map(([text, ids]) => ({ text, pruefidentifikatoren: [...ids].sort() }))
      .sort((a, b) => a.pruefidentifikatoren[0].localeCompare(b.pruefidentifikatoren[0]));
  }

  /** Rows arrive ordered by Prüfidentifikator, sort_path; one line may span several rows (one per via). */
  private group(rows: BedingungUsageRow[]): BedingungUsagePruefi[] {
    const pruefis: BedingungUsagePruefi[] = [];
    let current: BedingungUsagePruefi | undefined;
    let lastSortPath: string | undefined;
    for (const row of rows) {
      if (current?.pruefidentifikator !== row.pruefidentifikator) {
        current = {
          pruefidentifikator: row.pruefidentifikator,
          description: row.description,
          lines: [],
        };
        pruefis.push(current);
        lastSortPath = undefined;
      }
      if (row.sort_path !== lastSortPath) {
        current.lines.push({
          segmentgroupKey: row.segmentgroup_key,
          segmentCode: row.segment_code,
          dataElement: row.data_element,
          qualifier: row.qualifier,
          lineName: row.line_name,
          lineAhbStatus: row.line_ahb_status,
          sortPath: row.sort_path,
          via: [],
        });
        lastSortPath = row.sort_path;
      }
      const line = current.lines[current.lines.length - 1];
      if (!line.via.includes(row.via)) {
        line.via.push(row.via);
      }
    }
    for (const p of pruefis) {
      for (const line of p.lines) {
        line.via.sort(compareVia);
      }
    }
    return pruefis;
  }
}
