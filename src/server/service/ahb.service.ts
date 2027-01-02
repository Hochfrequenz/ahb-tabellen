import { EdifactFormatVersion } from '@hochfrequenz/efoli';
import { Ahb } from '../../app/core/api/models';
import AHBRepository, {
  FileType,
  MAX_SEARCH_EXPORT_ROWS,
  SearchPayload,
  SearchResult,
} from '../repository/ahb';
import { XlsxGeneratorService } from '../infrastructure/xlsx-generator.service';
import { BusyError, ValidationError } from '../infrastructure/errors';
import { assertPruefi, resolveFormatVersion, parseFileType } from './validation';
import { extractEbdKey } from './ebd';

/** Exports that run or wait; further ones are turned away. */
export const MAX_PENDING_EXPORTS = 4;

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
  private static pendingExports = 0;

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
   *
   * @param signal aborted when nobody waits for the file any more: a waiting export then does not
   *   run and leaves its place, a running one skips the file.
   * @throws {@link BusyError} with {@link MAX_PENDING_EXPORTS} exports running or waiting.
   */
  public async exportSearch(
    payload: SearchPayload,
    signal?: AbortSignal
  ): Promise<{ content: Buffer; total: number; exported: number }> {
    const search = this.validateSearch(payload);
    const assertWanted = (): void => {
      if (signal?.aborted) throw new Error('Export aborted');
    };
    assertWanted();
    if (AhbService.pendingExports >= MAX_PENDING_EXPORTS) {
      throw new BusyError('Too many exports at once, try again in a few seconds', 10);
    }

    AhbService.pendingExports++;
    let holdsPlace = true;
    const leave = (): void => {
      if (holdsPlace) AhbService.pendingExports--;
      holdsPlace = false;
    };
    let started = false;
    const leaveIfWaiting = (): void => {
      if (!started) leave();
    };
    signal?.addEventListener('abort', leaveIfWaiting);

    const result = AhbService.exportQueue.then(async () => {
      assertWanted();
      started = true;
      const { items, total } = await this.repository.searchAhbLines(search, MAX_SEARCH_EXPORT_ROWS);
      assertWanted();
      const content = new XlsxGeneratorService().generateSearchXlsx(items, total);
      return { content, total, exported: items.length };
    });
    AhbService.exportQueue = result.catch(() => undefined);
    return result.finally(leave);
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
