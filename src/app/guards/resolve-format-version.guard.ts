import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { resolveFormatVersionParam } from '../shared/utils/resolve-format-version';

/**
 * Replaces `current` or a date in `/ahb/:formatVersion/:pruefi` by the FV code and keeps the query
 * parameters. It is a guard and not part of the page, because the search field of the page
 * navigates while it is created, which would cancel a redirect started there.
 */
export const resolveFormatVersionGuard: CanActivateFn = (route): boolean | UrlTree => {
  const { formatVersion, pruefi } = route.params;
  const resolved = resolveFormatVersionParam(formatVersion);
  if (resolved === formatVersion) return true;
  return inject(Router).createUrlTree(['/ahb', resolved, pruefi], {
    queryParams: route.queryParams,
    fragment: route.fragment ?? undefined,
  });
};
