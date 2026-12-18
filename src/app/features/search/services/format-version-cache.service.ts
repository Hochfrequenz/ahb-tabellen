import { Injectable, inject } from '@angular/core';
import { Observable, BehaviorSubject, of, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';
import { FormatVersionsService } from '../../../core/api/services/format-versions.service';

interface CachedFormatVersions {
  data: string[];
  timestamp: number;
  expiresAt: number;
  /** The format version that was valid when the list was fetched from the API */
  fetchedWhileValid?: string;
}

@Injectable({
  providedIn: 'root',
})
export class FormatVersionCacheService {
  private formatVersionsService = inject(FormatVersionsService);

  private readonly CACHE_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds
  // A list without the version valid today is kept only briefly: the data may deliver it late.
  private readonly INCOMPLETE_CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour in milliseconds
  private readonly CACHE_KEY = 'format_versions_cache';

  private formatVersionsSubject = new BehaviorSubject<string[]>([]);
  public formatVersions$ = this.formatVersionsSubject.asObservable();

  constructor() {
    this.loadFromCache();
  }

  /**
   * Get format versions, either from cache or API
   */
  getFormatVersions(): Observable<string[]> {
    const cached = this.getCachedData();

    if (cached && this.isCacheValid(cached) && this.isCacheCurrent(cached)) {
      this.formatVersionsSubject.next(cached.data);
      return of(cached.data);
    }

    return this.fetchFromApi();
  }

  /**
   * Force refresh from API
   */
  refreshFormatVersions(): Observable<string[]> {
    return this.fetchFromApi();
  }

  /**
   * Get the format version that is valid today (German time). If the data does not contain it,
   * the newest earlier one is returned. The position in the list says nothing about validity:
   * the last entry is a future version only until it takes effect.
   *
   * @returns The current format version, or null if not available
   */
  getCurrentFormatVersion(): string | null {
    const formatVersions = this.formatVersionsSubject.value;
    if (!Array.isArray(formatVersions)) return null;
    const validToday: string = getCurrentEdifactFormatVersion();
    // The list is sorted ascending, and codes like FV2610 sort chronologically as strings.
    return formatVersions.filter(v => v <= validToday).at(-1) ?? null;
  }

  /**
   * Get the latest format version (last in the list)
   * This is typically a development/preview version.
   *
   * @returns The latest format version, or null if not available
   */
  getLatestFormatVersion(): string | null {
    const formatVersions = this.formatVersionsSubject.value;
    if (Array.isArray(formatVersions) && formatVersions.length > 0) {
      return formatVersions[formatVersions.length - 1];
    }
    return null;
  }

  /**
   * Check if a format version is the one valid today
   *
   * @param formatVersion The format version to check
   * @returns True if the format version is the one valid today
   */
  isCurrentFormatVersion(formatVersion: string): boolean {
    return this.getCurrentFormatVersion() === formatVersion;
  }

  /**
   * Check if a format version is the latest version (development/preview)
   *
   * @param formatVersion The format version to check
   * @returns True if the format version is the latest version
   */
  isLatestFormatVersion(formatVersion: string): boolean {
    return this.getLatestFormatVersion() === formatVersion;
  }

  /**
   * Get cached data from localStorage
   */
  private getCachedData(): CachedFormatVersions | null {
    try {
      const cached = localStorage.getItem(this.CACHE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      console.warn('Failed to parse cached format versions:', error);
      return null;
    }
  }

  /**
   * Check if cached data is still valid
   */
  private isCacheValid(cached: CachedFormatVersions): boolean {
    return Date.now() < cached.expiresAt;
  }

  /**
   * Check if cached data can still name the format version valid today. A list without it is
   * fetched again, because the version may have been added to the data after the list was
   * cached. If the API did not have it either when the list was fetched, the list is reused
   * until it expires, which for such a list is after an hour (see `cacheData`).
   */
  private isCacheCurrent(cached: CachedFormatVersions): boolean {
    const validToday = getCurrentEdifactFormatVersion();
    return (
      (Array.isArray(cached.data) && cached.data.includes(validToday)) ||
      cached.fetchedWhileValid === validToday
    );
  }

  /**
   * Load format versions from cache on service initialization
   */
  private loadFromCache(): void {
    const cached = this.getCachedData();
    if (cached && this.isCacheValid(cached)) {
      this.formatVersionsSubject.next(cached.data);
    }
  }

  /**
   * Fetch format versions from API and cache them
   */
  private fetchFromApi(): Observable<string[]> {
    // Taken when the request starts: a response arriving after midnight answers for this version.
    const validWhenRequested = getCurrentEdifactFormatVersion();
    return this.formatVersionsService.getFormatVersions().pipe(
      tap((formatVersions: string[]) => {
        this.cacheData(formatVersions, validWhenRequested);
        this.formatVersionsSubject.next(formatVersions);
      }),
      catchError(error => {
        console.error('Failed to fetch format versions:', error);
        // Return cached data if available, even if expired
        const cached = this.getCachedData();
        if (cached) {
          this.formatVersionsSubject.next(cached.data);
          return of(cached.data);
        }
        return throwError(() => error);
      })
    );
  }

  /**
   * Cache the format versions data
   */
  private cacheData(data: string[], validWhenRequested: string): void {
    const now = Date.now();
    const complete = Array.isArray(data) && data.includes(validWhenRequested);
    const cacheData: CachedFormatVersions = {
      data,
      timestamp: now,
      expiresAt: now + (complete ? this.CACHE_DURATION_MS : this.INCOMPLETE_CACHE_DURATION_MS),
      fetchedWhileValid: validWhenRequested,
    };

    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(cacheData));
    } catch (error) {
      console.warn('Failed to cache format versions:', error);
    }
  }

  /**
   * Clear the cache
   */
  clearCache(): void {
    localStorage.removeItem(this.CACHE_KEY);
    this.formatVersionsSubject.next([]);
  }

  /**
   * Get cache info for debugging
   */
  getCacheInfo(): { isCached: boolean; isExpired: boolean; expiresAt?: number; dataCount: number } {
    const cached = this.getCachedData();
    return {
      isCached: !!cached,
      isExpired: cached ? !this.isCacheValid(cached) : true,
      expiresAt: cached?.expiresAt,
      dataCount: cached?.data.length || 0,
    };
  }
}
