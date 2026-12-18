import { getFormatOfPruefidentifikator } from '@hochfrequenz/efoli';
import { ENV_VARS } from '../infrastructure/app-config';
import type { Ahb } from '../../app/core/api/models';
import { hasEbdData } from '../../app/shared/utils/ebd-format-versions';
import type { AhbDiffResult, AhbDiffSide } from '../repository/ahbDiff';
import { DETAILED_FORMAT_TO_PLAIN } from '../repository/bedingungUsage';
import type { BedingungUsageResult } from '../service/bedingungUsage.service';

/**
 * Ready-made URLs in MCP tool results, so an agent hands finished links to the human instead of
 * building them from templates. Built in the MCP layer only: the services (and with them the REST
 * API) never see a `links` field, so every builder here copies before it adds.
 */

const DEFAULT_APP_BASE_URL = 'https://ahb-tabellen.hochfrequenz.app';
/** Links to other apps always point to production, regardless of the own environment. */
const EBD_BASE_URL = 'https://ebd.hochfrequenz.app';
const MAKO_PROZESSE_BASE_URL = 'https://mako-prozesse.hochfrequenz.app';
const BEDINGUNGSBAUM_BASE_URL = 'https://bedingungsbaum.hochfrequenz.app';

export const LINKS_DESCRIPTION =
  'Results carry a "links" object with ready-made URLs; give them to the user unchanged.';

const enc = encodeURIComponent;
const FORMAT_PLACEHOLDER = '{format}';

export interface LinkBuilder {
  ahbUrl(formatVersion: string, pruefi: string): string;
  compareUrl(pruefi: string, formatVersionOld: string, formatVersionNew: string): string;
  ebdUrl(formatVersion: string, ebdKey: string): string;
  processesUrl(pruefi: string): string;
  /** `{expression}` stays a literal placeholder: the caller inserts the URL-encoded expression. */
  bedingungsbaumTemplate(formatVersion: string, format: string): string;
  /** Page "Verwendung einer Bedingung"; pass `'{format}'` as `format` for a template. */
  bedingungUrl(formatVersion: string, format: string, key: string): string;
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
    processesUrl: pruefi => `${MAKO_PROZESSE_BASE_URL}/prozesse?pruefi=${enc(pruefi)}`,
    bedingungsbaumTemplate: (fv, format) =>
      `${BEDINGUNGSBAUM_BASE_URL}/tree/?format_version=${enc(fv)}&format=${enc(format)}&expression={expression}`,
    bedingungUrl: (fv, format, key) =>
      `${appBase}/bedingung/${enc(fv)}/${format === FORMAT_PLACEHOLDER ? format : enc(format)}/${enc(key)}`,
  };
}

/** Copy of a `get_ahb` result with `links` on top level and on every line with an `ebd_key` (unless the EBD app has no data for the format version). */
export function withAhbLinks(
  ahb: Ahb,
  formatVersion: string,
  pruefi: string,
  builder: LinkBuilder
): Ahb & {
  links: { app: string; mako_prozesse: string };
  link_templates?: { bedingungsbaum: string };
} {
  // Throws for an unknown Prüfidentifikator: the result then simply has no template.
  let format: string | undefined;
  try {
    format = getFormatOfPruefidentifikator(pruefi);
  } catch {
    format = undefined;
  }
  return {
    ...ahb,
    lines: ahb.lines.map(line =>
      line.ebd_key && hasEbdData(formatVersion)
        ? { ...line, links: { ebd: builder.ebdUrl(formatVersion, line.ebd_key) } }
        : { ...line }
    ),
    links: {
      app: builder.ahbUrl(formatVersion, pruefi),
      mako_prozesse: builder.processesUrl(pruefi),
    },
    ...(format
      ? {
          link_templates: { bedingungsbaum: builder.bedingungsbaumTemplate(formatVersion, format) },
        }
      : {}),
  };
}

/**
 * Copy of a `search_bedingung_usage` result with the link to the page "Verwendung einer
 * Bedingung": `links.app` when the format is known (named in the call, or the one format of the
 * returned Prüfidentifikatoren), otherwise `link_templates.app` with `{format}` left to fill.
 * `requestedFormat` is the format of the call; the service has already validated it.
 */
export function withUsageLinks(
  result: BedingungUsageResult,
  requestedFormat: string | undefined,
  builder: LinkBuilder
): BedingungUsageResult & { links?: { app: string }; link_templates?: { app: string } } {
  const { formatVersion, bedingung } = result;
  const named = requestedFormat?.trim().toUpperCase();
  if (named) {
    return { ...result, links: { app: builder.bedingungUrl(formatVersion, named, bedingung) } };
  }
  const formats = new Set<string>();
  for (const { pruefidentifikator } of result.pruefis) {
    try {
      const detailed = getFormatOfPruefidentifikator(pruefidentifikator);
      formats.add(DETAILED_FORMAT_TO_PLAIN[detailed] ?? detailed);
    } catch {
      // unknown Prüfidentifikator: contributes no format
    }
  }
  if (formats.size === 1) {
    const [format] = formats;
    return { ...result, links: { app: builder.bedingungUrl(formatVersion, format, bedingung) } };
  }
  return {
    ...result,
    link_templates: { app: builder.bedingungUrl(formatVersion, FORMAT_PLACEHOLDER, bedingung) },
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
