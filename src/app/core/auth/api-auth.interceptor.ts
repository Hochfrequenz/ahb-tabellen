import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthFacade } from './auth.facade';

/**
 * Attach the user's access token to calls to our own backend API — and only those, so the token
 * is never sent to third-party hosts (ahbicht, bedingungsbaum, …).
 *
 * When the backend rejects a token we sent with 401, the user is sent to sign in again (once; see
 * `AuthFacade.recoverFromUnauthorized`). A 401 for a request sent WITHOUT a token is passed on
 * unchanged: signing in again would not help when no audience/scope is configured, and anonymous
 * users are handled by the route guard.
 */
export const apiAuthInterceptor: HttpInterceptorFn = (req, next) => {
  // The generated client concatenates `rootUrl + '/api/...'` verbatim, so an APP_API_URL with a
  // trailing slash yields `https://host//api/...`. Accept that verbatim form as well as the
  // normalized one, or such a deployment would silently send protected calls without a token.
  const apiUrl = environment.apiUrl;
  const root = [`${apiUrl}/api`, `${apiUrl.replace(/\/+$/, '')}/api`].find(candidate =>
    req.url.startsWith(`${candidate}/`)
  );
  if (!root) {
    return next(req);
  }
  // Public endpoints (see the backend's api-auth.ts) must not depend on a token: exact match on
  // the URL without query string / fragment.
  const path = req.url.split(/[?#]/, 1)[0];
  if (path === `${root}/datenstand` || path === `${root}/health`) {
    return next(req);
  }
  const auth = inject(AuthFacade);
  return auth
    .getAccessToken()
    .pipe(
      switchMap(token =>
        token
          ? next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
              catchError((error: unknown) =>
                error instanceof HttpErrorResponse && error.status === 401
                  ? auth.recoverFromUnauthorized(error)
                  : throwError(() => error)
              )
            )
          : next(req)
      )
    );
};
