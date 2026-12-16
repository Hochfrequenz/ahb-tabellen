import { Injectable, inject } from '@angular/core';
import { AuthService as Auth0Service } from '@auth0/auth0-angular';
import { AccountInfo, InteractionRequiredAuthError } from '@azure/msal-browser';
import {
  BehaviorSubject,
  combineLatest,
  defer,
  firstValueFrom,
  merge,
  Observable,
  of,
  throwError,
} from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, switchMap, take } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AUTH_IS_DEVELOPMENT, MSAL_CLIENT } from './msal.tokens';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from './safe-storage';
import { safeInternalTarget } from './safe-target';

export type AuthProviderId = 'auth0' | 'microsoft';

export interface AuthUser {
  email?: string;
  name?: string;
  sub?: string;
  provider: AuthProviderId | 'dev';
}

const ACTIVE_PROVIDER_KEY = 'ahb.activeAuthProvider';

/**
 * sessionStorage key holding when we last redirected to sign in because a token could not be
 * obtained silently (ms). Cleared again by the next successful silent token fetch.
 */
const REAUTH_AT_KEY = 'ahb.apiReauthAt';

/**
 * sessionStorage key holding when we last redirected to sign in because the backend rejected a
 * token we sent (HTTP 401). Separate from {@link REAUTH_AT_KEY} and deliberately NOT cleared by a
 * successful token fetch: when the backend rejects every token (e.g. a misconfigured audience),
 * the silent fetch keeps succeeding, so clearing on success would let the 401 redirect loop.
 */
const UNAUTHORIZED_REAUTH_AT_KEY = 'ahb.apiUnauthorizedReauthAt';

/**
 * sessionStorage flag set once a 401-triggered re-authentication did not help: the backend
 * rejected the fresh token too. From then on, for the rest of the tab session (or until the user
 * signs in explicitly), a 401 is passed through instead of redirecting again — otherwise a backend
 * that rejects every token (a configuration mismatch) would redirect the user over and over.
 */
const UNAUTHORIZED_REAUTH_GAVE_UP_KEY = 'ahb.apiUnauthorizedReauthGaveUp';

/** Silent-renewal path: within this window a second re-auth redirect is refused (loop guard). */
const REAUTH_LOOP_WINDOW_MS = 60_000;

/**
 * 401 path: a 401 this soon after a 401-triggered redirect means signing in again did not help,
 * so we give up for the session (see {@link UNAUTHORIZED_REAUTH_GAVE_UP_KEY}). Generous, because
 * it also has to cover the time the user spends on the sign-in page.
 */
const UNAUTHORIZED_INEFFECTIVE_WINDOW_MS = 5 * 60_000;

/** Why a re-authentication is attempted; decides which loop guard applies. */
type ReauthReason = 'token' | 'unauthorized';

/** Rejection value of a refused re-authentication; each caller turns it into its own `cause`. */
const REAUTH_REFUSED = Symbol('reauth-refused');

/**
 * Auth0 errors from `getAccessTokenSilently` that only an interactive sign-in can resolve (the
 * session or refresh token is gone or expired, or consent is missing). Anything else — network
 * failures, timeouts, configuration errors — is surfaced instead, since a redirect would not fix it.
 */
const AUTH0_RELOGIN_ERRORS = new Set([
  'login_required',
  'consent_required',
  'interaction_required',
  'missing_refresh_token',
  'invalid_grant',
]);

function isAuth0ReloginError(error: unknown): boolean {
  const code = (error as { error?: unknown } | null)?.error;
  return typeof code === 'string' && AUTH0_RELOGIN_ERRORS.has(code);
}

/** sessionStorage key holding the route the user was heading to before being asked to sign in. */
export const POST_LOGIN_TARGET_KEY = 'ahb.postLoginTarget';

const DEV_USER: AuthUser = {
  email: 'local@development.com',
  name: 'Local Development User',
  sub: 'local-development',
  provider: 'dev',
};

/**
 * Single seam over the two independent identity providers (Auth0 and Microsoft Entra ID via
 * MSAL). Guards and components depend on this facade, never on a specific SDK, so a user may be
 * signed in through either provider. In development it short-circuits to a stub user, exactly as
 * the previous inline `isDevelopment` checks did.
 */
@Injectable({ providedIn: 'root' })
export class AuthFacade {
  private readonly auth0 = inject(Auth0Service);
  private readonly msal = inject(MSAL_CLIENT);
  private readonly isDevelopment = inject(AUTH_IS_DEVELOPMENT);

  /** MSAL has no reactive auth state, so we track it ourselves and refresh it on init/login. */
  private readonly msalAuthenticated$ = new BehaviorSubject<boolean>(false);

  /** In-flight MSAL initialization, shared across callers so init/redirect handling runs once. */
  private initialization?: Promise<void>;

  /** In-flight re-authentication redirect, shared so concurrent API calls trigger only one. */
  private reauthRedirect?: Promise<never>;

  readonly isAuthenticated$: Observable<boolean>;
  readonly isLoading$: Observable<boolean>;
  readonly user$: Observable<AuthUser | null>;

  constructor() {
    if (this.isDevelopment) {
      this.isAuthenticated$ = of(true);
      this.isLoading$ = of(false);
      this.user$ = of(DEV_USER);
      return;
    }

    // Do NOT read msal.getAllAccounts() here: MSAL throws if queried before initialize().
    // The state starts false and is set in initializeMsal(), run by the app initializer.
    // A definitive "yes" from either provider must not wait on the other. combineLatest alone
    // emits nothing until BOTH have reported, and Auth0's isAuthenticated$ is gated behind its own
    // loading check — so a Hochfrequenz employee with a cached Microsoft account would sit behind
    // Auth0's session round trip before being recognised, penalising exactly the audience the
    // second provider exists for. "No" still requires both to have answered, so nothing reports
    // anonymous while a check is still in flight.
    this.isAuthenticated$ = merge(
      this.auth0.isAuthenticated$.pipe(filter(authed => authed)),
      this.msalAuthenticated$.pipe(filter(authed => authed)),
      combineLatest([this.auth0.isAuthenticated$, this.msalAuthenticated$]).pipe(
        map(([auth0Authed, msalAuthed]) => auth0Authed || msalAuthed)
      )
    ).pipe(distinctUntilChanged());

    this.isLoading$ = this.auth0.isLoading$;

    this.user$ = combineLatest([this.auth0.user$, this.msalAuthenticated$]).pipe(
      map(([auth0User, msalAuthed]) => this.resolveUser(auth0User, msalAuthed))
    );
  }

  /**
   * Start a sign-in with the chosen provider, optionally returning the user to `target` afterwards.
   *
   * Every caller passes a user-influenced value here (`?target=…` from the guard, `router.url` from
   * the header), so the target is sanitized once, in this one place, rather than at each call site
   * where the checks could drift apart or be forgotten. A hostile target is dropped, but the
   * sign-in itself still proceeds — the user asked to log in, and only their destination was bad.
   */
  login(provider: AuthProviderId, target?: string): void {
    // In the dev stub the user is already "signed in"; never fire a real provider redirect
    // (keeps the "stub unless ?realauth=1" contract).
    if (this.isDevelopment) {
      return;
    }
    safeStorageSet(localStorage, ACTIVE_PROVIDER_KEY, provider);
    // An explicit sign-in is a fresh start: allow 401-triggered re-authentication again.
    safeStorageRemove(sessionStorage, UNAUTHORIZED_REAUTH_GAVE_UP_KEY);

    // safeInternalTarget collapses anything unsafe (and anything absent) to '/', which is also
    // the app root — i.e. "no particular destination", so there is nothing worth carrying.
    const safe = safeInternalTarget(target);
    const resolved = safe === '/' ? undefined : safe;

    if (provider === 'auth0') {
      // Auth0 restores its own target from appState. Clear the Microsoft key so a target stashed
      // by an abandoned Microsoft attempt can't leak into this session's callback.
      safeStorageRemove(sessionStorage, POST_LOGIN_TARGET_KEY);
      this.auth0.loginWithRedirect(resolved ? { appState: { target: resolved } } : undefined);
    } else {
      // MSAL's redirect response carries no app-level state, so the target rides in sessionStorage
      // and is re-validated by the callback route before it navigates.
      if (resolved) {
        safeStorageSet(sessionStorage, POST_LOGIN_TARGET_KEY, resolved);
      } else {
        safeStorageRemove(sessionStorage, POST_LOGIN_TARGET_KEY);
      }
      void this.msal.loginRedirect({ scopes: environment.entraScopes });
    }
  }

  logout(): void {
    if (this.isDevelopment) {
      return;
    }
    safeStorageRemove(localStorage, ACTIVE_PROVIDER_KEY);
    // Derive the effective provider from the live MSAL session rather than the persisted hint:
    // a cached Microsoft account keeps `isAuthenticated$` true, so it must drive logout even when
    // the key is missing or stale (otherwise the user gets stuck in a "can't log out" loop).
    if (this.msalAuthenticated$.value) {
      // Both sessions are stored in the browser, so an Auth0 session next to the Microsoft one would
      // survive the redirect and leave the user signed in. It must be gone before we navigate away.
      void firstValueFrom(this.auth0.logout({ openUrl: false }), { defaultValue: undefined })
        .catch((error: unknown) =>
          console.error('[auth] Clearing the local Auth0 session failed:', error)
        )
        .then(() => this.msal.logoutRedirect({ postLogoutRedirectUri: window.location.origin }));
    } else {
      this.auth0.logout({ logoutParams: { returnTo: window.location.origin } });
    }
  }

  /**
   * Access token for the backend API, from the provider of the current user — exactly the one
   * `user$` reports, so the tie-break and the "anonymous" case cannot drift from what the UI shows.
   * `user$` only emits once Auth0 has finished loading, which also keeps us from asking Auth0 for a
   * token while it is still processing its redirect callback.
   *
   * Emits `null` — meaning "send no token" — under the dev stub, when signed out, or when the
   * audience/scope for the user's provider is not configured; the API then answers 401, which is
   * loud rather than silent.
   *
   * When the session can only be renewed interactively — Microsoft `interaction_required`, Auth0
   * `login_required` / `missing_refresh_token` / `consent_required` — the user is redirected to
   * sign in again with the same provider, at most once per minute (see `reauthenticate`). Other
   * failures error the request.
   */
  getAccessToken(): Observable<string | null> {
    if (this.isDevelopment) {
      return of(null);
    }
    return this.user$.pipe(
      take(1),
      switchMap((user): Observable<string | null> => {
        if (user?.provider === 'microsoft') {
          const account = this.msalAccount();
          const scope = environment.entraApiScope;
          return account && scope ? defer(() => this.acquireMsalToken(account, scope)) : of(null);
        }
        if (user?.provider === 'auth0') {
          const audience = environment.auth0Audience;
          return audience
            ? this.auth0.getAccessTokenSilently({ authorizationParams: { audience } }).pipe(
                map(token => {
                  safeStorageRemove(sessionStorage, REAUTH_AT_KEY);
                  return token ?? null;
                }),
                catchError((error: unknown) =>
                  isAuth0ReloginError(error)
                    ? defer(() => this.sharedReauth(user, error, 'token'))
                    : throwError(() => error)
                )
              )
            : of(null);
        }
        return of(null);
      })
    );
  }

  /**
   * The backend answered 401 to a request that carried one of our tokens: the token was rejected
   * (revoked session, expired between fetch and use, …). Send the user through sign-in again with
   * the provider of the current session. If another 401 arrives within five minutes of such a
   * redirect, signing in again evidently did not help (e.g. the backend rejects every token
   * because of a configuration mismatch): we log it and stop redirecting for the rest of the tab
   * session, passing the error through. Without a signed-in user there is nobody to
   * re-authenticate and `cause` is re-thrown; the route guard is what sends anonymous users to
   * sign in.
   *
   * Never emits: it either navigates away (and never settles) or errors.
   */
  recoverFromUnauthorized(cause: unknown): Observable<never> {
    if (this.isDevelopment) {
      return throwError(() => cause);
    }
    return this.user$.pipe(
      take(1),
      switchMap(user =>
        user && user.provider !== 'dev'
          ? defer(() => this.sharedReauth(user, cause, 'unauthorized'))
          : throwError(() => cause)
      )
    );
  }

  private async acquireMsalToken(account: AccountInfo, scope: string): Promise<string> {
    try {
      const result = await this.msal.acquireTokenSilent({ scopes: [scope], account });
      safeStorageRemove(sessionStorage, REAUTH_AT_KEY);
      return result.accessToken;
    } catch (error) {
      if (!(error instanceof InteractionRequiredAuthError)) {
        throw error;
      }
      return this.sharedReauth({ provider: 'microsoft' }, error, 'token');
    }
  }

  /**
   * A page load fires several API calls at once; they must share ONE redirect, or the SDK rejects
   * the later ones (MSAL: `interaction_in_progress`) and those surface as spurious HTTP errors.
   * Only the redirect is shared: when it is refused or fails, each caller gets its OWN `cause`.
   */
  private sharedReauth(
    user: Pick<AuthUser, 'provider'>,
    cause: unknown,
    reason: ReauthReason
  ): Promise<never> {
    if (!this.reauthRedirect) {
      const attempt = this.reauthenticate(user, reason);
      this.reauthRedirect = attempt;
      // A refused or failed attempt must not be memoised: a later call may try again.
      attempt.catch(() => {
        if (this.reauthRedirect === attempt) {
          this.reauthRedirect = undefined;
        }
      });
    }
    return this.reauthRedirect.catch(() => {
      throw cause;
    });
  }

  /**
   * The session cannot be renewed silently, or the backend rejected its token: send the user
   * through sign-in again with the same provider, returning them to where they were. The page
   * navigates away, so on success the returned promise never settles — resolving or rejecting
   * would fire a spurious API request / error right before the redirect.
   *
   * Loop guards, per reason (each with its own sessionStorage timestamp):
   * - `token`: no second redirect within a minute; the timestamp is cleared by the next
   *   successful silent token fetch.
   * - `unauthorized`: a second 401 within five minutes of the redirect means it did not help;
   *   give up for the session (see {@link UNAUTHORIZED_REAUTH_GAVE_UP_KEY}).
   *
   * Rejects with {@link REAUTH_REFUSED} when refused, or with the SDK error when the redirect
   * itself fails (logged here, since callers re-throw their own cause instead).
   */
  private reauthenticate(user: Pick<AuthUser, 'provider'>, reason: ReauthReason): Promise<never> {
    const refuse = (): Promise<never> => Promise.reject(REAUTH_REFUSED);

    const loopKey = reason === 'token' ? REAUTH_AT_KEY : UNAUTHORIZED_REAUTH_AT_KEY;
    const lastAt = Number(safeStorageGet(sessionStorage, loopKey));
    const sinceLast = Number.isFinite(lastAt) && lastAt > 0 ? Date.now() - lastAt : Infinity;
    if (reason === 'token' && sinceLast < REAUTH_LOOP_WINDOW_MS) {
      return refuse();
    }
    if (reason === 'unauthorized') {
      if (safeStorageGet(sessionStorage, UNAUTHORIZED_REAUTH_GAVE_UP_KEY)) {
        return refuse();
      }
      if (sinceLast < UNAUTHORIZED_INEFFECTIVE_WINDOW_MS) {
        safeStorageSet(sessionStorage, UNAUTHORIZED_REAUTH_GAVE_UP_KEY, String(Date.now()));
        console.error(
          '[auth] The API rejected the token again right after signing in again. Not redirecting ' +
            'again in this tab session; check that APP_AUTH0_AUDIENCE / APP_ENTRA_API_SCOPE match ' +
            'the audiences the backend accepts.'
        );
        return refuse();
      }
    }

    let redirect: () => Promise<unknown>;
    const target = safeInternalTarget(window.location.pathname + window.location.search);
    if (user.provider === 'microsoft') {
      const account = this.msalAccount();
      const scope = environment.entraApiScope;
      if (!account || !scope) {
        return refuse();
      }
      // MSAL carries no app state across the redirect; the callback route restores the target.
      // Mirror login(): never leave a stale target behind when there is nothing to carry.
      if (target !== '/') {
        safeStorageSet(sessionStorage, POST_LOGIN_TARGET_KEY, target);
      } else {
        safeStorageRemove(sessionStorage, POST_LOGIN_TARGET_KEY);
      }
      redirect = () => this.msal.acquireTokenRedirect({ scopes: [scope], account });
    } else if (user.provider === 'auth0') {
      const audience = environment.auth0Audience;
      if (!audience) {
        return refuse();
      }
      redirect = () =>
        firstValueFrom(
          this.auth0.loginWithRedirect({
            authorizationParams: { audience },
            ...(target !== '/' ? { appState: { target } } : {}),
          }),
          { defaultValue: undefined }
        );
    } else {
      return refuse();
    }

    safeStorageSet(sessionStorage, loopKey, String(Date.now()));
    return redirect().then(
      () => new Promise<never>(() => undefined),
      (error: unknown) => {
        // No redirect happened, so it must not count against the loop guard.
        safeStorageRemove(sessionStorage, loopKey);
        console.error('[auth] Redirect to sign in again failed:', error);
        throw error;
      }
    );
  }

  /**
   * Initialize MSAL and process any pending redirect response. Both the app initializer and the
   * MSAL callback route call this on the redirect round-trip, so it is idempotent: the in-flight
   * promise is cached and reused (and cleared on failure so a later call can retry). No-op under
   * the development stub.
   */
  initializeMsal(): Promise<void> {
    if (this.isDevelopment) {
      return Promise.resolve();
    }
    if (!this.initialization) {
      this.initialization = this.doInitializeMsal().catch(error => {
        this.initialization = undefined;
        throw error;
      });
    }
    return this.initialization;
  }

  private async doInitializeMsal(): Promise<void> {
    await this.msal.initialize();
    // navigateToLoginRequestUrl: false — we own post-login routing (MsalCallbackComponent). Left
    // at the default (true), MSAL navigates back to whichever URL loginRedirect was called from
    // (the landing page, or any page the header button was used on), overriding our own redirect
    // to the stashed target. Still load-bearing now that the /login chooser is gone.
    const result = await this.msal.handleRedirectPromise({ navigateToLoginRequestUrl: false });
    if (result?.account) {
      this.msal.setActiveAccount(result.account);
    }
    this.msalAuthenticated$.next(this.msal.getAllAccounts().length > 0);
  }

  /** The live Microsoft account, if any — never read before `initializeMsal()` has run. */
  private msalAccount(): AccountInfo | null {
    return this.msalAuthenticated$.value
      ? (this.msal.getActiveAccount() ?? this.msal.getAllAccounts()[0] ?? null)
      : null;
  }

  private resolveUser(
    auth0User:
      { email?: string | null; name?: string | null; sub?: string | null } | null | undefined,
    msalAuthed: boolean
  ): AuthUser | null {
    // Resolve from the actual sessions present, not the persisted hint: a live MSAL account must
    // surface a user even if the active-provider key was cleared or never written.
    const account = msalAuthed ? this.msalAccount() : null;
    const microsoftUser: AuthUser | null = account
      ? {
          email: account.username,
          name: account.name ?? undefined,
          sub: account.localAccountId,
          provider: 'microsoft',
        }
      : null;
    const auth0Resolved: AuthUser | null = auth0User
      ? {
          email: auth0User.email ?? undefined,
          name: auth0User.name ?? undefined,
          sub: auth0User.sub ?? undefined,
          provider: 'auth0',
        }
      : null;

    if (microsoftUser && auth0Resolved) {
      // Both signed in (unusual): let the persisted hint break the tie, defaulting to Microsoft.
      return safeStorageGet(localStorage, ACTIVE_PROVIDER_KEY) === 'auth0'
        ? auth0Resolved
        : microsoftUser;
    }
    return microsoftUser ?? auth0Resolved;
  }
}
