import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { resolveFormatVersionParam } from '../shared/utils/resolve-format-version';

/**
 * Replaces `current` or a date in `/bedingung/:formatVersion/:format/:key` by the FV code and
 * keeps query and fragment (the `pruefi` filter), like `resolveFormatVersionGuard` does for the
 * AHB page.
 */
export const resolveBedingungFormatVersionGuard: CanActivateFn = (route): boolean | UrlTree => {
  const { formatVersion, format, key } = route.params;
  const resolved = resolveFormatVersionParam(formatVersion);
  if (resolved === formatVersion) return true;
  return inject(Router).createUrlTree(['/bedingung', resolved, format, key], {
    queryParams: route.queryParams,
    fragment: route.fragment ?? undefined,
  });
};
