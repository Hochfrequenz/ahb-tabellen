// Also brings in the global `Window.__APP_CONFIG__` declaration.
import type { RuntimeConfig } from '../../environments/runtime-config';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../auth/safe-storage';

/**
 * Reach measurement with the self-hosted Umami of the hf-apps-collection platform
 * (stacks/umami in Hochfrequenz/hf-apps-collection, HAPPS-10).
 *
 * Off unless the deployment sets `APP_UMAMI_WEBSITE_ID`: the id reaches the bundle only through
 * `window.__APP_CONFIG__` (rendered by the Express server), never from an environment file. That
 * runtime switch is what keeps production dark until the data protection officer has signed off.
 */

/**
 * The public tracker host. Not `umami.hochfrequenz.app`, which is only the (gated) dashboard. The
 * tracker derives its collect endpoint from its own `src`, so no `data-host-url` is needed.
 */
export const UMAMI_SCRIPT_URL = 'https://analytics.hochfrequenz.app/script.js';

/** The tracker skips every event while this localStorage key is set (opt-out). */
export const UMAMI_DISABLED_KEY = 'umami.disabled';

/** Global name the tracker looks up through `data-before-send`. */
export const UMAMI_BEFORE_SEND_NAME = 'umamiBeforeSend';

/**
 * Query parameters kept in the tracked `url` and `referrer`; every other parameter is dropped.
 * Only parameters that say which part of the app is used, and that the app itself writes:
 *
 * - `query`: search term on `/search` and inside an AHB (`/ahb/:fv/:pruefi?query=`)
 * - `fv-old`, `fv-new`: the two format versions of an AHB comparison (`/compare/:pruefi`)
 * - `format-version`: format version of a Prüfi comparison (`/compare-pruefis/:old/:new`)
 * - `version`: MIG version in the MIG view (`/mig/:fv/:format`)
 *
 * Deliberately not listed: `target` (post-login redirect, carries a whole internal URL),
 * `node` (MIG tree node, too fine-grained to be worth it), `realauth` (developer switch) and
 * every OAuth parameter (`code`, `state`, `error`, `error_description`, `iss`, `session_state`).
 */
export const UMAMI_QUERY_ALLOWLIST: ReadonlySet<string> = new Set([
  'query',
  'fv-old',
  'fv-new',
  'format-version',
  'version',
]);

/** Kept values longer than this are dropped: a search term is short, pasted content is not. */
export const UMAMI_MAX_VALUE_LENGTH = 100;

/**
 * Patterns for personal data and market location identifiers, checked against the NORMALIZED
 * value (see `normalizeForPatternCheck`). A kept parameter whose value matches is dropped
 * entirely, which matters for the free-text `query`. Lookarounds instead of `\b`: `\b` does not
 * separate a letter from a digit, so `malo51238696781` would slip through. No lookbehind
 * `(?<!…)`: it is a SyntaxError in Safari before 16.4 and would break the whole bundle there,
 * hence `(?:^|\D)`.
 */
const SENSITIVE_VALUE_PATTERNS: readonly RegExp[] = [
  /(?:^|\D)\d{11}(?!\d)/, // MaLo-ID
  /DE[0-9A-Z]{31}/i, // Zählpunktbezeichnung / MeLo-ID
  /(?:^|[^0-9A-Z])[ECD]\d{10}(?!\d)/i, // NeLo-, TR- and SR-ID
  /\d{10,}/, // any long run of digits (catches the above when split oddly, phone numbers, …)
];

/**
 * Remove the separators people type into identifiers (whitespace, dots, hyphens, underscores,
 * slashes), so `512 386 967 81` or `512.3869.6781` is checked as `51238696781`.
 */
function normalizeForPatternCheck(value: string): string {
  return value.replace(/[\s._\-/\\]+/g, '');
}

/** The part of the tracker's payload the hook touches; everything else passes through. */
export interface UmamiPayload {
  url?: string;
  referrer?: string;
  screen?: string;
  language?: string;
  [key: string]: unknown;
}

export type UmamiBeforeSend = (type: string, payload: UmamiPayload) => UmamiPayload;

declare global {
  interface Window {
    umamiBeforeSend?: UmamiBeforeSend;
  }
}

const ABSOLUTE_URL = /^[a-z][a-z\d+.-]*:/i;
const PLACEHOLDER_BASE = 'https://placeholder.invalid';

function isSensitive(value: string): boolean {
  return (
    value.length > UMAMI_MAX_VALUE_LENGTH ||
    value.includes('@') || // e-mail address; no search term in this app needs an `@`
    /%[0-9a-f]{2}/i.test(value) || // still percent-encoded after decoding: fail closed
    SENSITIVE_VALUE_PATTERNS.some(pattern => pattern.test(normalizeForPatternCheck(value)))
  );
}

/** The fallback when parsing fails: drop query and hash rather than risk sending them. */
function stripQueryAndHash(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Remove the hash and every query parameter that is not allowlisted or whose value looks
 * sensitive. Relative URLs stay relative, absolute ones absolute; an empty string stays empty.
 */
export function sanitizeTrackedUrl(url: string): string {
  if (!url) return url;
  try {
    const absolute = ABSOLUTE_URL.test(url);
    const parsed = new URL(url, PLACEHOLDER_BASE);

    const kept = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      if (UMAMI_QUERY_ALLOWLIST.has(key) && !isSensitive(value)) kept.append(key, value);
    });
    const search = kept.toString();
    parsed.search = search ? `?${search}` : '';
    parsed.hash = '';

    return absolute ? parsed.href : `${parsed.pathname}${parsed.search}`;
  } catch {
    return stripQueryAndHash(url);
  }
}

/**
 * Hook the tracker calls before every send (`data-before-send`). Drops screen resolution and
 * language (data protection officer's requirement) and cleans `url` and `referrer`. Never throws
 * and never cancels an event: on an unexpected error it strips query and hash completely.
 */
export function umamiBeforeSend(_type: string, payload: UmamiPayload): UmamiPayload {
  if (!payload || typeof payload !== 'object') return payload;
  try {
    delete payload.screen;
    delete payload.language;
    if (typeof payload.url === 'string') payload.url = sanitizeTrackedUrl(payload.url);
    if (typeof payload.referrer === 'string') {
      payload.referrer = sanitizeTrackedUrl(payload.referrer);
    }
  } catch {
    if (typeof payload.url === 'string') payload.url = stripQueryAndHash(payload.url);
    if (typeof payload.referrer === 'string') {
      payload.referrer = stripQueryAndHash(payload.referrer);
    }
  }
  return payload;
}

/** The website id this deployment configured, or `undefined` if the measurement is off. */
export function configuredUmamiWebsiteId(win: Window = window): string | undefined {
  const config: RuntimeConfig | undefined = win.__APP_CONFIG__;
  const id = config?.umamiWebsiteId;
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : undefined;
}

/**
 * Load the Umami tracker if this deployment configured a website id; otherwise do nothing.
 * Called once at startup, before the Angular bootstrap. Returns the added script element.
 */
export function loadUmami(
  win: Window = window,
  doc: Document = document
): HTMLScriptElement | null {
  const websiteId = configuredUmamiWebsiteId(win);
  if (!websiteId) return null;
  if (doc.querySelector(`script[src="${UMAMI_SCRIPT_URL}"]`)) return null;

  // Must exist before the tracker runs: it resolves the hook by name when it sends.
  win.umamiBeforeSend = umamiBeforeSend;

  const script = doc.createElement('script');
  script.defer = true;
  script.src = UMAMI_SCRIPT_URL;
  script.setAttribute('data-website-id', websiteId);
  script.setAttribute('data-before-send', UMAMI_BEFORE_SEND_NAME);
  script.setAttribute('data-do-not-track', 'true');
  script.setAttribute('data-exclude-hash', 'true');
  // No `data-exclude-search`: the hook keeps the allowlisted query parameters.
  doc.head.appendChild(script);
  return script;
}

/**
 * `localStorage`, or `null` where merely touching it throws (storage blocked by the browser).
 * The tracker then cannot read the opt-out either, which the opt-out page tells the visitor.
 */
export function browserLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Whether the visitor opted out of the measurement in this browser. */
export function isUmamiOptedOut(storage: Storage | null = browserLocalStorage()): boolean {
  return storage !== null && Boolean(safeStorageGet(storage, UMAMI_DISABLED_KEY));
}

/** Opt out of (`true`) or back into (`false`) the measurement in this browser. */
export function setUmamiOptedOut(
  optedOut: boolean,
  storage: Storage | null = browserLocalStorage()
): void {
  if (storage === null) return;
  if (optedOut) safeStorageSet(storage, UMAMI_DISABLED_KEY, '1');
  else safeStorageRemove(storage, UMAMI_DISABLED_KEY);
}
