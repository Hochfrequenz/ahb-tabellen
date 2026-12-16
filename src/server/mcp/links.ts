import { ENV_VARS } from '../infrastructure/app-config';
import type { Ahb } from '../../app/core/api/models';
import type { AhbDiffResult, AhbDiffSide } from '../repository/ahbDiff';

/**
 * Ready-made URLs in MCP tool results, so an agent hands finished links to the human instead of
 * building them from templates. Built in the MCP layer only: the services (and with them the REST
 * API) never see a `links` field, so every builder here copies before it adds.
 */

const DEFAULT_APP_BASE_URL = 'https://ahb-tabellen.hochfrequenz.app';
/** Links to other apps always point to production, regardless of the own environment. */
const EBD_BASE_URL = 'https://ebd.hochfrequenz.app';
const MAKO_PROZESSE_BASE_URL = 'https://mako-prozesse.hochfrequenz.app';

/**
 * Format versions the EBD app has no data for: it drops them at build time and from its version
 * list, so a link would open an empty page. Source: `EXCLUDED_FORMAT_VERSIONS` in
 * `src/server/excluded-format-versions.ts` and `src/lib/data/retired-ebds.js` of
 * Hochfrequenz/entscheidungsbaumdiagramme (FV2204 is only in the latter; it has no data there either).
 * The web UI builds its EBD links in `ahb-table.component.ts` and `comparison-table.component.ts`,
 * not from a shared place, and is not changed here.
 */
export const EBD_UNSUPPORTED_FORMAT_VERSIONS: readonly string[] = [
  'FV2104',
  'FV2110',
  'FV2204',
  'FV2210',
  'FV2304',
  'FV2310',
];

export const LINKS_DESCRIPTION =
  'Results carry a "links" object with ready-made URLs; give them to the user unchanged.';

const enc = encodeURIComponent;

function hasEbdData(formatVersion: string): boolean {
  return !EBD_UNSUPPORTED_FORMAT_VERSIONS.includes(formatVersion);
}

export interface LinkBuilder {
  ahbUrl(formatVersion: string, pruefi: string): string;
  compareUrl(pruefi: string, formatVersionOld: string, formatVersionNew: string): string;
  ebdUrl(formatVersion: string, ebdKey: string): string;
  processSearchUrl(pruefi: string): string;
}

/**
 * Resolved when tools are registered, not at import time (same reason as `bedingung-hint.ts`):
 * `APP_BASE_URL` must be read after the process environment is loaded. Only the own app host is
 * configurable; `APP_EBD_BASE_URL` points the browser UI at stage and must not leak into results.
 */
export function createLinkBuilder(env: NodeJS.ProcessEnv = process.env): LinkBuilder {
  const appBase = (env[ENV_VARS.baseUrl] || DEFAULT_APP_BASE_URL).replace(/\/+$/, '');
  return {
    ahbUrl: (fv, pruefi) => `${appBase}/ahb/${enc(fv)}/${enc(pruefi)}`,
    compareUrl: (pruefi, fvOld, fvNew) =>
      `${appBase}/compare/${enc(pruefi)}?fv-old=${enc(fvOld)}&fv-new=${enc(fvNew)}`,
    ebdUrl: (fv, ebdKey) => `${EBD_BASE_URL}/ebd/?formatversion=${enc(fv)}&ebd=${enc(ebdKey)}`,
    processSearchUrl: pruefi => `${MAKO_PROZESSE_BASE_URL}/prozesse?q=${enc(pruefi)}`,
  };
}

/** Copy of a `get_ahb` result with `links` on top level and on every line with an `ebd_key` (unless the EBD app has no data for the format version). */
export function withAhbLinks(
  ahb: Ahb,
  formatVersion: string,
  pruefi: string,
  builder: LinkBuilder
): Ahb & { links: { app: string; mako_prozesse: string } } {
  return {
    ...ahb,
    lines: ahb.lines.map(line =>
      line.ebd_key && hasEbdData(formatVersion)
        ? { ...line, links: { ebd: builder.ebdUrl(formatVersion, line.ebd_key) } }
        : { ...line }
    ),
    links: {
      app: builder.ahbUrl(formatVersion, pruefi),
      mako_prozesse: builder.processSearchUrl(pruefi),
    },
  };
}

function withSideLinks(side: AhbDiffSide | null, formatVersion: string, builder: LinkBuilder) {
  if (!side) return side;
  return side.ebd_key && hasEbdData(formatVersion)
    ? { ...side, links: { ebd: builder.ebdUrl(formatVersion, side.ebd_key) } }
    : { ...side };
}

/** Copy of a `get_ahb_diff` result with `links` on top level and inside each side with an `ebd_key`. */
export function withDiffLinks(diff: AhbDiffResult, builder: LinkBuilder) {
  const { pruefidentifikator, format_version_old: fvOld, format_version_new: fvNew } = diff.meta;
  return {
    ...diff,
    lines: diff.lines.map(line => ({
      ...line,
      old: withSideLinks(line.old, fvOld, builder),
      new: withSideLinks(line.new, fvNew, builder),
    })),
    links: { app: builder.compareUrl(pruefidentifikator, fvOld, fvNew) },
  };
}
