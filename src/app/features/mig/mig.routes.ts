import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';

/**
 * `/mig`, `/mig/:formatVersion` and `/mig/:formatVersion/:format` in one route, so the page
 * stays the same instance when it picks a MIG for a format version (and loads the list once).
 */
export function migPageMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length > 2) return null;
  const posParams: Record<string, UrlSegment> = {};
  if (segments[0]) posParams['formatVersion'] = segments[0];
  if (segments[1]) posParams['format'] = segments[1];
  return { consumed: segments, posParams };
}

export const MIG_ROUTES: Routes = [
  {
    matcher: migPageMatcher,
    loadComponent: async () =>
      (await import('./views/mig-page/mig-page.component')).MigPageComponent,
  },
];
