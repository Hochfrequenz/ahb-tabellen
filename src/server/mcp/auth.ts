import { RequestHandler } from 'express';
import { auth } from 'express-oauth2-jwt-bearer';

/** MCP HTTP endpoint path. */
export const MCP_PATH = '/mcp';

/** Identity providers whose access tokens the MCP endpoint accepts. */
export type McpProviderKind = 'auth0' | 'entra';

/**
 * One OAuth 2.0 authorization server the MCP resource server trusts. Tokens are dispatched
 * to the matching provider by their (unverified) `iss` claim, then fully validated by that
 * provider's `express-oauth2-jwt-bearer` middleware (signature via JWKS, `iss`, `aud`, `exp`).
 */
export interface McpAuthProvider {
  kind: McpProviderKind;
  /** Exact `iss` claim value used to dispatch a token to this provider. */
  issuer: string;
  /** Value handed to `express-oauth2-jwt-bearer` (`issuerBaseURL`); usually === `issuer`. */
  issuerBaseURL: string;
  /**
   * Accepted token audiences (API identifiers) for this provider. A token is accepted when its
   * `aud` claim matches ANY entry.
   *
   * A list rather than a single value because a hostname migration cannot be done with one: an
   * audience is an OAuth resource identifier, not a URL a client follows, so no HTTP redirect can
   * move a client off the old one. Register the new audience alongside the old, let clients move
   * at their own pace, then drop the old entry on an announced date. Always at least one element.
   */
  audiences: string[];
}

/**
 * Auth config for the MCP endpoint. When absent (no provider env set), the MCP endpoint runs
 * unauthenticated (local dev / spike). One or more providers may be configured; a token is
 * accepted if it is valid for any one of them.
 */
export interface McpAuthConfig {
  /**
   * RFC 9728 `resource` value (canonical MCP URI). `MCP_RESOURCE`, or the first http(s) audience
   * when every provider lists exactly one.
   */
  resource: string;
  /** Trusted authorization servers, in advertisement order (Auth0 first for back-compat). */
  providers: McpAuthProvider[];
}

/**
 * Split an audience env var into the accepted audiences. Comma-separated, so a value with no
 * comma stays exactly what it was before this became a list. Blank entries are dropped and
 * duplicates collapsed, with the first occurrence keeping its position — order matters, because
 * the first http(s) entry is the default RFC 9728 `resource`.
 */
function parseAudiences(raw: string | undefined): string[] {
  return [
    ...new Set(
      (raw ?? '')
        .split(',')
        .map(a => a.trim())
        .filter(Boolean)
    ),
  ];
}

/**
 * Read MCP auth config from the environment. Providers are independent and may be combined:
 *
 * - Auth0: `MCP_AUTH0_ISSUER_BASE_URL` + `MCP_AUTH0_AUDIENCE`.
 * - Entra: `MCP_ENTRA_TENANT_ID` (→ `https://login.microsoftonline.com/{tenant}/v2.0`) or an
 *   explicit `MCP_ENTRA_ISSUER` override, plus `MCP_ENTRA_AUDIENCE`.
 *
 * Either audience variable takes a COMMA-SEPARATED list, so one deployment can accept an old and
 * a new audience at the same time during a migration. A value with no comma behaves exactly as it
 * did before this was a list.
 *
 * For each provider, setting exactly one of its vars throws: a partial config almost certainly
 * means a misconfigured deployment, and silently exposing the endpoint would be worse. When no
 * provider is configured, returns `undefined` (auth intentionally disabled).
 */
export function loadMcpAuthConfig(env: NodeJS.ProcessEnv = process.env): McpAuthConfig | undefined {
  const providers: McpAuthProvider[] = [];

  // --- Auth0 ---
  const auth0Issuer = env['MCP_AUTH0_ISSUER_BASE_URL'];
  const auth0Audience = env['MCP_AUTH0_AUDIENCE'];
  if (auth0Issuer || auth0Audience) {
    const audiences = parseAudiences(auth0Audience);
    if (!auth0Issuer || audiences.length === 0) {
      throw new Error(
        'MCP Auth0 auth is partially configured: set BOTH MCP_AUTH0_ISSUER_BASE_URL and ' +
          'MCP_AUTH0_AUDIENCE to non-empty values (or neither).'
      );
    }
    providers.push({
      kind: 'auth0',
      issuer: auth0Issuer,
      issuerBaseURL: auth0Issuer,
      audiences,
    });
  }

  // --- Microsoft Entra ID ---
  const entraTenant = env['MCP_ENTRA_TENANT_ID'];
  const entraAudience = env['MCP_ENTRA_AUDIENCE'];
  const entraIssuer =
    env['MCP_ENTRA_ISSUER'] ??
    (entraTenant ? `https://login.microsoftonline.com/${entraTenant}/v2.0` : undefined);
  if (entraIssuer || entraAudience || entraTenant) {
    const audiences = parseAudiences(entraAudience);
    if (!entraIssuer || audiences.length === 0) {
      throw new Error(
        'MCP Entra auth is partially configured: set MCP_ENTRA_TENANT_ID (or MCP_ENTRA_ISSUER) ' +
          'AND MCP_ENTRA_AUDIENCE to non-empty values (or none).'
      );
    }
    providers.push({
      kind: 'entra',
      issuer: entraIssuer,
      issuerBaseURL: entraIssuer,
      audiences,
    });
  }

  if (providers.length === 0) {
    return undefined;
  }

  // The RFC 9728 `resource` must be the endpoint's canonical http(s) URL (it drives the
  // `.well-known/oauth-protected-resource` and `WWW-Authenticate` pointers). An Auth0 audience
  // already is that URL, but an Entra audience is an `api://…` Application ID URI, which is not
  // fetchable — so default to the first http(s) audience, and require an explicit MCP_RESOURCE
  // when none is (e.g. an Entra-only deployment).
  //
  // When any provider accepts SEVERAL audiences, that default is refused rather than guessed.
  // Mid-migration both the old and the new URL are valid audiences, but only one of them is
  // CANONICAL, and that is a deployment decision. Inferring it from list order would mean the
  // most natural edit — appending the new hostname after the existing one — silently keeps
  // advertising the retired hostname to every client that discovers this endpoint, which is the
  // exact failure the overlap exists to avoid.
  if (providers.some(p => p.audiences.length > 1) && !env['MCP_RESOURCE']) {
    throw new Error(
      'MCP_RESOURCE must be set explicitly when a provider accepts more than one audience: ' +
        'which audience is the canonical resource URL cannot be inferred from the order of ' +
        'MCP_AUTH0_AUDIENCE / MCP_ENTRA_AUDIENCE.'
    );
  }

  // `||`, not `??`: an empty MCP_RESOURCE counts as unset, as in the check above.
  const resource =
    env['MCP_RESOURCE'] || providers.flatMap(p => p.audiences).find(a => /^https?:\/\//i.test(a));
  if (!resource) {
    throw new Error(
      'MCP_RESOURCE must be set to the canonical https URL of the MCP endpoint when no ' +
        'configured provider audience is an http(s) URL (e.g. an Entra-only deployment whose ' +
        'audience is an api:// Application ID URI).'
    );
  }

  // Checked here rather than per request: an unparsable value would otherwise only surface as a
  // 500 from every /mcp response, and MCP_RESOURCE is hand-typed once several audiences are listed.
  if (!isHttpUrl(resource)) {
    throw new Error(`MCP_RESOURCE must be an absolute http(s) URL, got "${resource}".`);
  }

  // Clients request a token for the advertised resource (RFC 8707) and Auth0 issues it with that
  // value as `aud`. If it matches none of the accepted Auth0 audiences — a typo, a trailing slash —
  // every newly authorised client gets a token this server then rejects. Warn rather than throw:
  // the mismatch breaks /mcp only, and refusing to start would take the whole app down with it.
  const auth0 = providers.find(p => p.kind === 'auth0');
  if (auth0 && !auth0.audiences.includes(resource)) {
    console.warn(
      `[mcp] MCP_RESOURCE "${resource}" is not one of the accepted Auth0 audiences ` +
        `(${auth0.audiences.join(', ')}). Clients will request tokens for it that are then rejected.`
    );
  }

  return { resource, providers };
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/** RFC 9728 Protected Resource Metadata document. */
export interface ProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  bearer_methods_supported: string[];
}

export function protectedResourceMetadata(config: McpAuthConfig): ProtectedResourceMetadata {
  return {
    resource: config.resource,
    authorization_servers: config.providers.map(p => p.issuerBaseURL),
    bearer_methods_supported: ['header'],
  };
}

/**
 * RFC 9728 §3.1 metadata URL: the well-known segment is inserted between the origin and
 * the resource's path, e.g. `https://host/mcp` → `https://host/.well-known/oauth-protected-resource/mcp`.
 */
export function resourceMetadataUrl(config: McpAuthConfig): string {
  const url = new URL(config.resource);
  const path = url.pathname === '/' ? '' : url.pathname;
  return `${url.origin}/.well-known/oauth-protected-resource${path}`;
}

/** RFC 9728 §5.1 `WWW-Authenticate` value pointing clients at the resource metadata. */
export function wwwAuthenticateHeader(config: McpAuthConfig, error?: string): string {
  const parts = [`Bearer resource_metadata="${resourceMetadataUrl(config)}"`];
  if (error) {
    parts.push(`error="${error}"`);
  }
  return parts.join(', ');
}

/**
 * Decode — WITHOUT verifying — the `iss` claim of a JWT so the guard can pick the matching
 * provider's validator. The chosen validator still performs full signature/`aud`/`exp`
 * verification, so trusting this value for routing only is safe. Returns `undefined` when the
 * token is not a well-formed JWT or carries no string `iss`.
 */
export function unverifiedIssuer(token: string): string | undefined {
  const parts = token.split('.');
  if (parts.length < 2) {
    return undefined;
  }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.iss === 'string' ? payload.iss : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Build one `express-oauth2-jwt-bearer` validator per provider, keyed by exact `iss`.
 *
 * `audience` is handed the whole list: the library normalises a string to a one-element array and
 * accepts the token when its `aud` claim — string or array — intersects that list, so several
 * accepted audiences need no special handling here.
 */
export function buildValidators(config: McpAuthConfig): Map<string, RequestHandler> {
  return new Map(
    config.providers.map(p => [
      p.issuer,
      auth({ issuerBaseURL: p.issuerBaseURL, audience: p.audiences }),
    ])
  );
}

/**
 * Bearer-token guard for the MCP endpoint. Missing/malformed `Authorization` headers get an
 * immediate 401 with the RFC 9728 `WWW-Authenticate` pointer. Present tokens are dispatched by
 * their unverified `iss` to the matching provider's validator (signature via JWKS, `iss`,
 * `aud`, `exp`); an unknown issuer or a validation error yields 401 `invalid_token` — also with
 * the metadata pointer.
 *
 * @param validators issuer → validation middleware. Defaults to one Auth0/Entra `auth()` per
 *   configured provider; injectable so tests can drive real validation with local keys.
 */
export function requireBearer(
  config: McpAuthConfig,
  validators: Map<string, RequestHandler> = buildValidators(config)
): RequestHandler {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !/^Bearer\s+\S/i.test(header)) {
      res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(config));
      res.status(401).json({ error: 'unauthorized', message: 'Missing bearer token' });
      return;
    }
    const token = header.replace(/^Bearer\s+/i, '').trim();
    const validate = validators.get(unverifiedIssuer(token) ?? '');
    if (!validate) {
      res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(config, 'invalid_token'));
      res.status(401).json({ error: 'invalid_token', message: 'Invalid or expired token' });
      return;
    }
    validate(req, res, (err?: unknown) => {
      if (err) {
        res.setHeader('WWW-Authenticate', wwwAuthenticateHeader(config, 'invalid_token'));
        res.status(401).json({ error: 'invalid_token', message: 'Invalid or expired token' });
        return;
      }
      next();
    });
  };
}
