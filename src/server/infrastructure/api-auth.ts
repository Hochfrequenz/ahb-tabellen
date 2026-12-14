import type { RequestHandler } from 'express';
import { loadMcpAuthConfig, requireBearer, type McpAuthConfig } from '../mcp/auth';

/**
 * Paths (relative to the `/api` mount) that stay reachable without a token:
 * - `/health`: the Oh Dear monitoring endpoint. It has its own shared-secret check and Oh Dear
 *   cannot obtain an Auth0/Entra token.
 * - `/datenstand`: a non-sensitive publication date the footer shows on the unauthenticated
 *   landing page.
 * Exact matches only; anything else (including `/health/x`) goes through the guard.
 */
const PUBLIC_PATHS = new Set(['/health', '/datenstand']);

/**
 * Bearer-token guard for `/api`.
 *
 * Accepts the same Auth0 / Microsoft Entra access tokens as `/mcp` and is configured from the same
 * `MCP_*` variables (see `mcp/auth.ts`): the SPA requests tokens for those existing API
 * registrations, so no second set of audiences has to be provisioned. (The 401 responses therefore
 * carry the MCP `WWW-Authenticate` resource-metadata pointer; that is harmless for `/api`.)
 *
 * Fails closed: without a configured provider this throws at startup, unless the operator opted
 * out explicitly with `API_AUTH_DISABLED=true` (local development / the local docker-compose
 * stack). The opt-out deliberately does not depend on `ENVIRONMENT`, so a stack that forgets or
 * copies that variable cannot silently expose the API.
 *
 * @param validators injectable per-issuer validators, for tests (see `requireBearer`).
 * @param config the already parsed `MCP_*` config (`null`: none configured), so a caller that also
 *   mounts `/mcp` parses — and warns about — the environment only once. Read from `env` when
 *   omitted.
 */
export function requireApiAuth(
  env: NodeJS.ProcessEnv = process.env,
  validators?: Parameters<typeof requireBearer>[1],
  config: McpAuthConfig | null = loadMcpAuthConfig(env) ?? null
): RequestHandler {
  if (config) {
    warnOnSpaTokenMismatch(env, config);
    const bearer = requireBearer(config, validators);
    return (req, res, next) => (PUBLIC_PATHS.has(req.path) ? next() : bearer(req, res, next));
  }
  if (env['API_AUTH_DISABLED'] === 'true') {
    console.warn(
      '[api] Auth is DISABLED (API_AUTH_DISABLED=true) — /api is publicly accessible. Never set ' +
        'this on a deployed stack.'
    );
    return (_req, _res, next) => next();
  }
  throw new Error(
    '/api must not be public: configure MCP_AUTH0_ISSUER_BASE_URL + MCP_AUTH0_AUDIENCE and/or ' +
      'MCP_ENTRA_TENANT_ID + MCP_ENTRA_AUDIENCE, or set API_AUTH_DISABLED=true for local use.'
  );
}

/**
 * Startup check that the tokens the SPA requests will be accepted by the `/api` guard.
 *
 * The SPA requests its tokens for `APP_AUTH0_AUDIENCE` and `APP_ENTRA_API_SCOPE`, the guard accepts
 * the audiences in `MCP_AUTH0_AUDIENCE` / `MCP_ENTRA_AUDIENCE`. They are set separately (one is
 * frontend runtime config, the other backend config) and must agree: a typo, a trailing slash or a
 * stale hostname means every `/api` call of a signed-in user gets 401. Only warns: `/mcp` and
 * the public parts of the app still work, so refusing to start would take more down than it saves.
 *
 * - `APP_AUTH0_AUDIENCE` must be exactly one entry of the (comma-separated) `MCP_AUTH0_AUDIENCE`.
 * - `APP_ENTRA_API_SCOPE` is `<resource>/<scope>`, e.g. `api://<id>/access_as_user`. v2 access
 *   tokens for it carry `aud = <id>` (the bare client id, without `api://`), so `<id>` must be
 *   one of the `MCP_ENTRA_AUDIENCE` entries exactly as configured.
 * - An `MCP_ENTRA_AUDIENCE` entry starting with `api://` matches no v2 token's `aud` and is
 *   warned about on its own.
 *
 * Exported for tests.
 */
export function warnOnSpaTokenMismatch(env: NodeJS.ProcessEnv, config: McpAuthConfig): void {
  const auth0Audience = env['APP_AUTH0_AUDIENCE']?.trim();
  if (auth0Audience) {
    const accepted = config.providers.find(p => p.kind === 'auth0')?.audiences ?? [];
    if (!accepted.includes(auth0Audience)) {
      console.warn(
        `[api] APP_AUTH0_AUDIENCE "${auth0Audience}" is not one of the accepted Auth0 audiences ` +
          `(MCP_AUTH0_AUDIENCE: ${accepted.join(', ') || 'not set'}). Every /api call of a user ` +
          'signed in with Auth0 will be rejected with 401.'
      );
    }
  }

  const entraAudiences = config.providers.find(p => p.kind === 'entra')?.audiences ?? [];
  for (const audience of entraAudiences.filter(a => /^api:\/\//i.test(a))) {
    console.warn(
      `[api] MCP_ENTRA_AUDIENCE entry "${audience}" is an Application ID URI. v2 access tokens ` +
        'carry the bare client id as `aud`, so no token will match it; configure the client id ' +
        `("${audience.replace(/^api:\/\//i, '')}") instead.`
    );
  }

  const entraScope = env['APP_ENTRA_API_SCOPE']?.trim();
  if (entraScope) {
    const accepted = entraAudiences;
    // `api://<id>/access_as_user` -> `<id>`. Only the scope side is normalised: the audiences are
    // compared exactly as configured, because that is how the token validator compares them.
    const slash = entraScope.lastIndexOf('/');
    const resource = (slash > 0 ? entraScope.slice(0, slash) : entraScope).replace(
      /^api:\/\//i,
      ''
    );
    if (!accepted.includes(resource)) {
      console.warn(
        `[api] APP_ENTRA_API_SCOPE "${entraScope}" does not name one of the accepted Entra ` +
          `audiences (MCP_ENTRA_AUDIENCE: ${accepted.join(', ') || 'not set'}; expected ` +
          'api://<audience>/access_as_user). Every /api call of a user signed in with Microsoft ' +
          'will be rejected with 401.'
      );
    }
  }
}
