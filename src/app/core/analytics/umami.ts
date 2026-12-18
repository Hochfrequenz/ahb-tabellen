// Also brings in the global `Window.__APP_CONFIG__` declaration.
import type { RuntimeConfig } from '../../environments/runtime-config';
import { FORMAT_VERSION } from '../../shared/mcp-questions';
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

/** Validates the value of a kept query parameter; `null` means free text (pattern check only). */
export type UmamiParamValidator = ((value: string) => boolean) | null;

const isFormatVersion = (value: string): boolean => FORMAT_VERSION.test(value);

/**
 * MIG version as the MIG view writes it (`versionsnummer` of the MIG), e.g. `S2.1`, `G1.0a`,
 * `2.4c`, `1.1`. Checked against every MIG in xml-migs-and-ahbs.
 */
const MIG_VERSION = /^[A-Z]?\d{1,2}\.\d{1,2}[a-z]?$/;

const PRUEFI = /^\d{5}$/;

/**
 * Query parameters kept in the tracked `url` and `referrer`, each with the rule its value must
 * pass; every other parameter is dropped. Only parameters that say which part of the app is used,
 * and that the app itself writes:
 *
 * - `query`: search term on `/search` and inside an AHB (`/ahb/:fv/:pruefi?query=`). Free text,
 *   so no value rule (`null`), only the sensitive-value check below.
 * - `fv-old`, `fv-new`: the two format versions of an AHB comparison (`/compare/:pruefi`),
 *   `FV` plus four digits.
 * - `format-version`: format version of a Prüfi comparison (`/compare-pruefis/:old/:new`),
 *   `FV` plus four digits.
 * - `version`: MIG version in the MIG view (`/mig/:fv/:format`), e.g. `S2.1` or `2.4c`.
 * - `pruefi`: Prüfidentifikator the Bedingung page filters on (`/bedingung/:fv/:format/:nr`),
 *   exactly five digits.
 *
 * A parameter is kept only if it is listed here, its value passes the rule (or the rule is
 * `null`) and the value does not look sensitive (`isSensitive`), which applies to every kept
 * parameter, not only to `query`.
 *
 * Deliberately not listed: `target` (post-login redirect, carries a whole internal URL),
 * `node` (MIG tree node, too fine-grained to be worth it), `realauth` (developer switch) and
 * every OAuth parameter (`code`, `state`, `error`, `error_description`, `iss`, `session_state`).
 */
export const UMAMI_QUERY_ALLOWLIST: ReadonlyMap<string, UmamiParamValidator> = new Map<
  string,
  UmamiParamValidator
>([
  ['query', null],
  ['fv-old', isFormatVersion],
  ['fv-new', isFormatVersion],
  ['format-version', isFormatVersion],
  ['version', value => MIG_VERSION.test(value)],
  ['pruefi', value => PRUEFI.test(value)],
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
  /DE\d{11}[0-9A-Z]{20}/i, // Zählpunktbezeichnung / MeLo-ID: DE, grid operator (6), postcode (5), 20 chars
  /(?:^|[^0-9A-Z])[ECD]\d{10}(?!\d)/i, // NeLo-, TR- and SR-ID
  /\d{10,}/, // any long run of digits (catches the above when split oddly, phone numbers, …)
];

/**
 * NFKC first, so fullwidth digits (`５１２…`) become ASCII digits, then remove everything that is
 * not an ASCII letter or digit. Whatever separator someone types into an identifier (spaces,
 * dots, commas, colons, dashes of any kind, brackets, zero-width spaces, …) is gone, so
 * `512,386,967,81` or `(0151) 2345-678` is checked as one run of digits.
 */
function normalizeForPatternCheck(value: string): string {
  return value.normalize('NFKC').replace(/[^0-9A-Za-z]/g, '');
}

/** The part of the tracker's payload the hook touches; everything else passes through. */
export interface UmamiPayload {
  url?: string;
  referrer?: string;
  screen?: string;
  language?: string;
  name?: string;
  [key: string]: unknown;
}

/** Returning `null` tells the tracker not to send the event. */
export type UmamiBeforeSend = (type: string, payload: UmamiPayload) => UmamiPayload | null;

declare global {
  interface Window {
    umamiBeforeSend?: UmamiBeforeSend;
  }
}

const ABSOLUTE_URL = /^[a-z][a-z\d+.-]*:/i;
const PLACEHOLDER_BASE = 'https://placeholder.invalid';

function isSensitive(value: string): boolean {
  const nfkc = value.normalize('NFKC');
  return (
    value.length > UMAMI_MAX_VALUE_LENGTH ||
    nfkc.includes('@') || // e-mail address, fullwidth `＠` included; no search term needs one
    /%[0-9a-f]{2}/i.test(nfkc) || // still percent-encoded after decoding: fail closed
    SENSITIVE_VALUE_PATTERNS.some(pattern => pattern.test(normalizeForPatternCheck(value)))
  );
}

function isKept(key: string, value: string): boolean {
  const validator = UMAMI_QUERY_ALLOWLIST.get(key);
  if (validator === undefined) return false; // not allowlisted
  return (validator === null || validator(value)) && !isSensitive(value);
}

/** The fallback when parsing fails: drop query and hash rather than risk sending them. */
function stripQueryAndHash(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Remove the hash and every query parameter that is not allowlisted, fails its value rule or
 * whose value looks sensitive. Relative URLs stay relative, absolute ones absolute; an empty
 * string stays empty.
 */
export function sanitizeTrackedUrl(url: string): string {
  if (!url) return url;
  try {
    const absolute = ABSOLUTE_URL.test(url);
    const parsed = new URL(url, PLACEHOLDER_BASE);

    const kept = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      if (isKept(key, value)) kept.append(key, value);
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
 * Clean the referrer. One of this app's own pages (relative, or absolute with the app's origin)
 * is cleaned like `url`. A page of another site is reduced to its origin: its path and query are
 * that site's business and may carry anything (a mail client's message id, a name, a search). An
 * empty referrer stays empty; one that cannot be parsed, or has no real origin (`data:`,
 * `about:`), becomes empty.
 */
export function sanitizeReferrer(
  ref: string,
  currentOrigin: string = window.location.origin
): string {
  if (!ref) return ref;
  try {
    // Resolved against the app's origin, so a relative path is "own" and a protocol-relative
    // `//other.example/…` is foreign.
    const parsed = new URL(ref, currentOrigin);
    if (parsed.origin === currentOrigin) return sanitizeTrackedUrl(ref);
    return parsed.origin === 'null' ? '' : parsed.origin;
  } catch {
    return '';
  }
}

/** Sanitized url of the last pageview sent, to drop a repeated pageview of the same url. */
let lastPageviewUrl: string | undefined;

/** Forget the last pageview url. For tests. */
export function resetUmamiBeforeSendState(): void {
  lastPageviewUrl = undefined;
}

/**
 * Remove a field so that it is not sent. Throws if it cannot (frozen payload): the caller then
 * cancels the event rather than send the field.
 */
function removeField(payload: UmamiPayload, key: 'screen' | 'language'): void {
  try {
    delete payload[key];
  } catch {
    // Non-configurable: fall back to overwriting; JSON.stringify skips `undefined`.
  }
  if (payload[key] !== undefined) payload[key] = undefined;
  if (payload[key] !== undefined) throw new Error(`cannot remove ${key}`);
}

/**
 * Hook the tracker calls before every send (`data-before-send`). Drops screen resolution and
 * language (data protection officer's requirement), cleans `url` and reduces `referrer` (see
 * `sanitizeReferrer`).
 *
 * Returns `null`, which the tracker takes as "do not send", in two cases:
 * - a pageview (no event `name`) whose cleaned url equals that of the last pageview: dropping a
 *   parameter (e.g. `node` in the MIG view) can turn two different addresses into the same one,
 *   and the second would only inflate the count;
 * - the payload cannot be cleaned at all.
 *
 * Never throws: on an unexpected error it strips query and hash from `url`, empties `referrer`,
 * and cancels the event if even that fails.
 */
export function umamiBeforeSend(type: string, payload: UmamiPayload): UmamiPayload | null {
  if (!payload || typeof payload !== 'object') return null;
  try {
    removeField(payload, 'screen');
    removeField(payload, 'language');
    if (typeof payload.url === 'string') payload.url = sanitizeTrackedUrl(payload.url);
    if (typeof payload.referrer === 'string') {
      payload.referrer = sanitizeReferrer(payload.referrer);
    }
  } catch {
    try {
      removeField(payload, 'screen');
      removeField(payload, 'language');
      if (typeof payload.url === 'string') payload.url = stripQueryAndHash(payload.url);
      if (typeof payload.referrer === 'string') payload.referrer = '';
      return payload;
    } catch {
      return null;
    }
  }

  if (type === 'event' && payload.name === undefined && typeof payload.url === 'string') {
    if (payload.url === lastPageviewUrl) return null;
    lastPageviewUrl = payload.url;
  }
  return payload;
}

/**
 * Shape of a Umami website id. Anything else (a placeholder like `TODO`, a typo) loads no tracker
 * and shows no opt-out UI.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The website id this deployment configured, or `undefined` if the measurement is off: unset,
 * empty, or not a UUID.
 */
export function configuredUmamiWebsiteId(win: Window = window): string | undefined {
  const config: RuntimeConfig | undefined = win.__APP_CONFIG__;
  const id = config?.umamiWebsiteId;
  if (typeof id !== 'string') return undefined;
  const trimmed = id.trim();
  return UUID.test(trimmed) ? trimmed : undefined;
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
