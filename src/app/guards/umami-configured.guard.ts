import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { configuredUmamiWebsiteId } from '../core/analytics/umami';

/**
 * Gates the opt-out page of the reach measurement: it only exists while this deployment
 * configured a Umami website id. Without one, a direct visit to `/reichweitenmessung` is
 * redirected to the start page. Uses the same helper as the tracker loader, so page, footer link
 * and tracker always agree.
 */
export const umamiConfiguredGuard: CanActivateFn = (): boolean | UrlTree => {
  if (configuredUmamiWebsiteId() !== undefined) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};
