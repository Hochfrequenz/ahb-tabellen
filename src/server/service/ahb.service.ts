import { EdifactFormatVersion } from '@hochfrequenz/efoli';
import { Ahb } from '../../app/core/api/models';
import AHBRepository, {
  FileType,
  MAX_SEARCH_EXPORT_ROWS,
  SearchPayload,
  SearchResult,
} from '../repository/ahb';
import { XlsxGeneratorService } from '../infrastructure/xlsx-generator.service';
import { ValidationError } from '../infrastructure/errors';
import { assertPruefi, resolveFormatVersion, parseFileType } from './validation';
import { extractEbdKey } from './ebd';

/**
 * Transport-agnostic application logic for AHB retrieval and search.
 *
 * Knows nothing about Express/HTTP or MCP: it validates primitive inputs, resolves
 * the requested file type, delegates to {@link AHBRepository}, and returns domain data
 * (or throws an {@link AppError} subclass). Each transport adapter is responsible for
 * serialization and protocol-specific concerns (headers, content types, ...).
 */
export default class AhbService {
  /**
   * Exports run one at a time, across all instances: the rows and the workbook of one take about
   * 100 MB, and the deployed container has 512 MB.
   */
  private static exportQueue: Promise<unknown> = Promise.resolve();

  private repository: AHBRepository;

  constructor(repository?: AHBRepository) {
    this.repository = repository ?? new AHBRepository();
  }

  /**
   * Retrieve an AHB for a given Prüfidentifikator and format version.
   * Returns the resolved {@link FileType} and the canonical (resolved) format version
   * alongside the content, so the caller can choose how to serialize it (JSON body vs.
   * binary download) and label a download with the resolved FV rather than the raw input
   * (which may have been a date or `current`).
   */
  public async getAhb(
    pruefi: string,
    formatVersion: string,
    format: string
  ): Promise<{ fileType: FileType; formatVersion: EdifactFormatVersion; content: Ahb | Buffer }> {
    assertPruefi(pruefi);
    const resolvedFormatVersion = resolveFormatVersion(formatVersion);

    const fileType = parseFileType(format);
    const content = await this.repository.get(pruefi, resolvedFormatVersion, fileType);

    // Enrich JSON lines with the detected EBD key (single source of truth for EBD
    // detection; the frontend/MCP build their own links from it). xlsx/csv are binary.
    if (fileType === FileType.JSON) {
      const ahb = content as Ahb;
      for (const line of ahb.lines) {
        line.ebd_key = extractEbdKey(line.value_pool_entry);
      }
    }

    return { fileType, formatVersion: resolvedFormatVersion, content };
  }

  /**
   * Full-text / filtered search over AHB lines. Validates the payload shape before
   * delegating to the repository.
   */
  public async searchAhbLines(payload: SearchPayload): Promise<SearchResult> {
    return this.repository.searchAhbLines(this.validateSearch(payload));
  }

  /**
   * All hits of a search as XLSX, regardless of its page, up to {@link MAX_SEARCH_EXPORT_ROWS}.
   * `total` larger than `exported` means that hits are missing in the file.
   */
  public async exportSearch(
    payload: SearchPayload
  ): Promise<{ content: Buffer; total: number; exported: number }> {
    const search = this.validateSearch(payload);
    const result = AhbService.exportQueue.then(async () => {
      const { items, total } = await this.repository.searchAhbLines(search, MAX_SEARCH_EXPORT_ROWS);
      const content = new XlsxGeneratorService().generateSearchXlsx(items, total);
      return { content, total, exported: items.length };
    });
    AhbService.exportQueue = result.catch(() => undefined);
    return result;
  }

  private validateSearch(payload: SearchPayload): SearchPayload {
    if (typeof payload?.page !== 'number' || payload.page < 1) {
      throw new ValidationError('page must be a positive integer');
    }
    if (typeof payload.pageSize !== 'number' || payload.pageSize < 1) {
      throw new ValidationError('pageSize must be a positive integer');
    }
    if (!Array.isArray(payload.sort)) {
      throw new ValidationError('sort must be an array');
    }
    if (typeof payload.q !== 'string') {
      throw new ValidationError('q must be a string');
    }

    // Whitelist the known fields (as the controller did before) so stray body
    // keys never reach the repository.
    const { page, pageSize, sort, q, filters } = payload;
    return { page, pageSize, sort, q, filters };
  }
}
