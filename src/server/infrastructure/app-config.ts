import type { EnvironmentInterface } from '../../app/environments/environment.interface';

/** Path the browser requests; `index.html` loads it before the application bundle. */
export const CONFIG_SCRIPT_PATH = '/config.js';

/**
 * The part of the frontend environment a deployment may override.
 *
 * `isProduction` is deliberately not overridable: it gates the automatic dummy-user login, so a
 * stray line in a stack's `.env` must not be able to switch it off. It stays compiled into the
 * bundle. Keep this type in sync with `src/app/environments/runtime-config.ts`.
 */
export type RuntimeConfig = Partial<Omit<EnvironmentInterface, 'isProduction'>>;

/**
 * Environment variable names, in the `APP_*` convention the sibling apps on the
 * hf-apps-collection platform already use.
 */
export const ENV_VARS = {
  apiUrl: 'APP_API_URL',
  baseUrl: 'APP_BASE_URL',
  bedingungsbaumBaseUrl: 'APP_BEDINGUNGSBAUM_BASE_URL',
  ebdBaseUrl: 'APP_EBD_BASE_URL',
  fristenkalenderBaseUrl: 'APP_FRISTENKALENDER_BASE_URL',
  makoProzesseBaseUrl: 'APP_MAKO_PROZESSE_BASE_URL',
  auth0Domain: 'APP_AUTH0_DOMAIN',
  auth0ClientId: 'APP_AUTH0_CLIENT_ID',
  auth0Audience: 'APP_AUTH0_AUDIENCE',
  entraClientId: 'APP_ENTRA_CLIENT_ID',
  entraAuthority: 'APP_ENTRA_AUTHORITY',
  entraScopes: 'APP_ENTRA_SCOPES',
  entraApiScope: 'APP_ENTRA_API_SCOPE',
  allowSearchIndexing: 'APP_ALLOW_SEARCH_INDEXING',
  enablePruefiComparison: 'APP_ENABLE_PRUEFI_COMPARISON',
  enableMigView: 'APP_ENABLE_MIG_VIEW',
  umamiWebsiteId: 'APP_UMAMI_WEBSITE_ID',
} as const satisfies Record<keyof RuntimeConfig, string>;

function setIfPresent<K extends keyof RuntimeConfig>(
  config: RuntimeConfig,
  key: K,
  value: RuntimeConfig[K] | undefined
): void {
  if (value !== undefined) config[key] = value;
}

/**
 * An unset variable and an empty (or whitespace-only) one both mean "keep the value compiled into
 * the bundle". Trimmed, so the SPA gets exactly the value the server-side startup checks compare
 * (e.g. `APP_AUTH0_AUDIENCE` against `MCP_AUTH0_AUDIENCE` in api-auth.ts): a stray space in a
 * `.env` would otherwise pass the check and still yield tokens the API rejects.
 */
function readString(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

/**
 * Parsed strictly rather than by truthiness. `APP_ALLOW_SEARCH_INDEXING=yes` silently meaning
 * `false` is the kind of misconfiguration that is only noticed months later, so it fails the
 * request instead.
 */
function readBoolean(env: NodeJS.ProcessEnv, name: string): boolean | undefined {
  const value = readString(env, name);
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be "true" or "false", got "${value}"`);
}

/** Comma-separated, e.g. `APP_ENTRA_SCOPES=openid,profile,email`. */
function readList(env: NodeJS.ProcessEnv, name: string): string[] | undefined {
  const value = readString(env, name);
  if (value === undefined) return undefined;
  const entries = value
    .split(',')
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0);
  // A value that is only separators (`,` or `, ,`) means the same as unset. Returning the empty
  // array instead would override the compiled scopes with none, and MSAL would sign in without
  // asking for any.
  return entries.length > 0 ? entries : undefined;
}

/** Shape of a Umami website id; the bundle accepts nothing else (see `umami.ts`). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Variables already warned about, so a misconfiguration is logged once, not per request. */
const warnedInvalid = new Set<string>();

/**
 * A UUID, or `undefined`. A value of another shape (a placeholder like `TODO`) is left out with a
 * warning instead of failing the request: the bundle would ignore it anyway, and a typo in an
 * optional measurement must not take the app down.
 */
function readUuid(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = readString(env, name);
  if (value === undefined || UUID.test(value)) return value;
  if (!warnedInvalid.has(name)) {
    warnedInvalid.add(name);
    console.warn(`${name} is not a UUID and is ignored, got "${value}"`);
  }
  return undefined;
}

/**
 * Collect the runtime configuration this deployment overrides.
 *
 * Only variables that are actually set appear in the result, so everything else falls back to the
 * values compiled into the bundle. That is what allows one image to serve stage and production
 * (ADR-0008 in Hochfrequenz/hf-apps-collection) while a developer running `ng serve` needs no
 * configuration at all.
 */
export function buildRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const config: RuntimeConfig = {};

  setIfPresent(config, 'apiUrl', readString(env, ENV_VARS.apiUrl));
  setIfPresent(config, 'baseUrl', readString(env, ENV_VARS.baseUrl));
  setIfPresent(config, 'bedingungsbaumBaseUrl', readString(env, ENV_VARS.bedingungsbaumBaseUrl));
  setIfPresent(config, 'ebdBaseUrl', readString(env, ENV_VARS.ebdBaseUrl));
  setIfPresent(config, 'fristenkalenderBaseUrl', readString(env, ENV_VARS.fristenkalenderBaseUrl));
  setIfPresent(config, 'makoProzesseBaseUrl', readString(env, ENV_VARS.makoProzesseBaseUrl));
  setIfPresent(config, 'auth0Domain', readString(env, ENV_VARS.auth0Domain));
  setIfPresent(config, 'auth0ClientId', readString(env, ENV_VARS.auth0ClientId));
  setIfPresent(config, 'entraClientId', readString(env, ENV_VARS.entraClientId));
  setIfPresent(config, 'entraAuthority', readString(env, ENV_VARS.entraAuthority));
  setIfPresent(config, 'entraScopes', readList(env, ENV_VARS.entraScopes));
  setIfPresent(config, 'auth0Audience', readString(env, ENV_VARS.auth0Audience));
  setIfPresent(config, 'entraApiScope', readString(env, ENV_VARS.entraApiScope));
  setIfPresent(config, 'allowSearchIndexing', readBoolean(env, ENV_VARS.allowSearchIndexing));
  setIfPresent(config, 'enablePruefiComparison', readBoolean(env, ENV_VARS.enablePruefiComparison));
  setIfPresent(config, 'enableMigView', readBoolean(env, ENV_VARS.enableMigView));
  // Unset, empty or not a UUID means no reach measurement at all: the bundle compiles no
  // fallback id.
  setIfPresent(config, 'umamiWebsiteId', readUuid(env, ENV_VARS.umamiWebsiteId));

  return config;
}

/**
 * Whether the server offers the MIG view's data: the `/api/migs`, `/api/mig/…` and
 * `/api/ahb-mig/…` routes and the AHB lines' `id_path`. Follows `APP_ENABLE_MIG_VIEW` like the
 * bundle does; unset, it matches the bundle's compiled default: off in the production image
 * (`NODE_ENV=production`), on for local development.
 */
export function isMigViewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readBoolean(env, ENV_VARS.enableMigView) ?? env['NODE_ENV'] !== 'production';
}

/**
 * Render the configuration as the script served at `/config.js`.
 *
 * `<` is escaped even though this is served as a standalone script rather than inlined into
 * HTML: it costs nothing and keeps the output safe if it is ever embedded in a `<script>` block.
 */
export function renderConfigScript(config: RuntimeConfig): string {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `window.__APP_CONFIG__ = ${json};\n`;
}
