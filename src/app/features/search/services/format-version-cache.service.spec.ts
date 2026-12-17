import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { FormatVersionsService } from '../../../core/api/services/format-versions.service';
import { FormatVersionCacheService } from './format-version-cache.service';

describe('FormatVersionCacheService', () => {
  const currentFormatVersionFor = (availableVersions: string[]): string | null => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FormatVersionsService,
          useValue: { getFormatVersions: () => of(availableVersions) },
        },
      ],
    });
    const service = TestBed.inject(FormatVersionCacheService);
    service.getFormatVersions().subscribe();
    return service.getCurrentFormatVersion();
  };

  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-17T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
    localStorage.clear();
  });

  it('returns the version valid today when it is the last one in the list', () => {
    expect(currentFormatVersionFor(['FV2510', 'FV2604', 'FV2610'])).toBe('FV2610');
  });

  it('returns the version valid today when a future version is already in the list', () => {
    expect(currentFormatVersionFor(['FV2604', 'FV2610', 'FV2704'])).toBe('FV2610');
  });

  it('switches to the next version at midnight German time', () => {
    const versions = ['FV2604', 'FV2610'];

    jest.setSystemTime(new Date('2026-09-30T21:59:59Z'));
    expect(currentFormatVersionFor(versions)).toBe('FV2604');

    TestBed.resetTestingModule();
    jest.setSystemTime(new Date('2026-09-30T22:00:00Z'));
    expect(currentFormatVersionFor(versions)).toBe('FV2610');
  });

  it('falls back to the newest earlier version when today’s version is not available', () => {
    expect(currentFormatVersionFor(['FV2510', 'FV2604', 'FV2704'])).toBe('FV2604');
  });

  it('returns the only version when the list has just one', () => {
    expect(currentFormatVersionFor(['FV2610'])).toBe('FV2610');
  });

  it('returns null when the list has only future versions', () => {
    expect(currentFormatVersionFor(['FV2704'])).toBeNull();
  });

  it('returns null when no version is available', () => {
    expect(currentFormatVersionFor([])).toBeNull();
  });

  describe('cached list', () => {
    const CACHE_KEY = 'format_versions_cache';
    const DAY_MS = 24 * 60 * 60 * 1000;

    const seedCache = (data: string[], extra: Record<string, unknown> = {}): void => {
      const now = Date.now();
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ data, timestamp: now - DAY_MS, expiresAt: now + 6 * DAY_MS, ...extra })
      );
    };

    const setUp = (api: jest.Mock): FormatVersionCacheService => {
      TestBed.configureTestingModule({
        providers: [{ provide: FormatVersionsService, useValue: { getFormatVersions: api } }],
      });
      return TestBed.inject(FormatVersionCacheService);
    };

    const loadOnce = (service: FormatVersionCacheService): string[] | undefined => {
      let result: string[] | undefined;
      service.getFormatVersions().subscribe(versions => (result = versions));
      return result;
    };

    it('uses a cached list that contains the version valid today without asking the API', () => {
      seedCache(['FV2604', 'FV2610']);
      const api = jest.fn(() => of(['FV2604', 'FV2610', 'FV2704']));
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2604', 'FV2610']);
      expect(api).not.toHaveBeenCalled();
    });

    it('asks the API when the cached list lacks the version valid today', () => {
      seedCache(['FV2510', 'FV2604']);
      const api = jest.fn(() => of(['FV2510', 'FV2604', 'FV2610']));
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604', 'FV2610']);
      expect(api).toHaveBeenCalledTimes(1);
      expect(service.getCurrentFormatVersion()).toBe('FV2610');
    });

    it('does not ask again on the next visit when the API lacks the version valid today too', () => {
      seedCache(['FV2510', 'FV2604']);
      const api = jest.fn(() => of(['FV2510', 'FV2604']));
      loadOnce(setUp(api));

      TestBed.resetTestingModule();
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604']);
      expect(api).toHaveBeenCalledTimes(1);
      expect(service.getCurrentFormatVersion()).toBe('FV2604');
    });

    it('asks again when the next format version takes effect while the cache is still valid', () => {
      jest.setSystemTime(new Date('2026-09-30T12:00:00Z'));
      seedCache(['FV2510', 'FV2604']);
      const api = jest.fn(() => of(['FV2510', 'FV2604', 'FV2610']));
      loadOnce(setUp(api));
      expect(api).not.toHaveBeenCalled();

      TestBed.resetTestingModule();
      jest.setSystemTime(new Date('2026-10-01T12:00:00Z'));
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604', 'FV2610']);
      expect(api).toHaveBeenCalledTimes(1);
      expect(service.getCurrentFormatVersion()).toBe('FV2610');
    });

    it('asks again later the same day when the data delivers the valid version late', () => {
      jest.setSystemTime(new Date('2026-10-01T08:00:00Z'));
      const api = jest
        .fn()
        .mockReturnValueOnce(of(['FV2510', 'FV2604']))
        .mockReturnValue(of(['FV2510', 'FV2604', 'FV2610']));
      loadOnce(setUp(api));

      TestBed.resetTestingModule();
      jest.setSystemTime(new Date('2026-10-01T10:00:00Z'));
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604', 'FV2610']);
      expect(api).toHaveBeenCalledTimes(2);
      expect(service.getCurrentFormatVersion()).toBe('FV2610');
    });

    it('records a list fetched across midnight for the version valid when it was requested', () => {
      jest.setSystemTime(new Date('2026-09-30T21:59:59Z'));
      const response = new Subject<string[]>();
      const api = jest
        .fn()
        .mockReturnValueOnce(response)
        .mockReturnValue(of(['FV2510', 'FV2604', 'FV2610']));
      setUp(api).getFormatVersions().subscribe();
      jest.setSystemTime(new Date('2026-09-30T22:00:00Z'));
      response.next(['FV2510', 'FV2604']);
      response.complete();

      TestBed.resetTestingModule();
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604', 'FV2610']);
      expect(api).toHaveBeenCalledTimes(2);
    });

    it('falls back to the cached list when the API fails', () => {
      seedCache(['FV2510', 'FV2604']);
      const api = jest.fn(() => throwError(() => new Error('offline')));
      const service = setUp(api);

      expect(loadOnce(service)).toEqual(['FV2510', 'FV2604']);
      expect(service.getCurrentFormatVersion()).toBe('FV2604');
    });
  });
});
