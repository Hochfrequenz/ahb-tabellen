import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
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
});
