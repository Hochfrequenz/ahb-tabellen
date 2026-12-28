import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpServices } from './services';
import { toToolResult } from './result';
import { EBD_JUMP_HINT } from './ebd-hint';
import { buildBedingungJumpHint } from './bedingung-hint';
import {
  createLinkBuilder,
  withAhbLinks,
  withDiffLinks,
  withUsageLinks,
  LINKS_DESCRIPTION,
} from './links';
import { Ahb } from '../../app/core/api/models';
import { MAX_SEARCH_PAGE_SIZE, SearchPayload } from '../repository/ahb';

/**
 * All AHB tools are read-only queries over a fixed data set.
 * `as const` so the literal boolean values are preserved for the SDK's `ToolAnnotations`.
 */
const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

const FORMAT_VERSION_DESC =
  'EDIFACT format version FVYYYY (e.g. "FV2410"), the keyword "current" (the version valid ' +
  'right now), or an ISO date (YYYY-MM-DD); "current" and dates are resolved server-side to the ' +
  'format version valid on that day.';
const PRUEFI_DESC = 'Prüfidentifikator: exactly 5 digits (e.g. "11001").';

/** Names of all registered MCP tools, in registration order (used by tests). */
export const MCP_TOOL_NAMES = [
  'get_ahb',
  'search_ahb_lines',
  'search_bedingung_usage',
  'get_ahb_diff',
  'get_ahb_diff_summary',
  'list_format_versions',
  'list_formate',
  'list_directions',
  'get_datenstand',
  'list_pruefis_by_format_version',
] as const;

const searchFilterCondition = z.object({
  eq: z.string().optional().describe('Exact match (case-sensitive).'),
  neq: z.string().optional().describe('Matches values not equal to this string.'),
  contains: z
    .string()
    .optional()
    .describe(
      'Case-insensitive match. Without * this is a substring match. A * makes the match prefix-anchored: text before the first * must be at the start of the field, * matches any text between segments, and text after the final segment may follow (for example, Änderung*TR matches values that start with Änderung and contain TR afterwards). * is treated as a literal character by the other operators (eq/neq/startsWith/endsWith/in).'
    ),
  startsWith: z
    .string()
    .optional()
    .describe('Value starts with this string. Case-insensitive, unlike eq.'),
  endsWith: z
    .string()
    .optional()
    .describe('Value ends with this string. Case-insensitive, unlike eq.'),
  in: z.array(z.string()).optional().describe('Value equals any of these strings.'),
  isNull: z
    .boolean()
    .optional()
    .describe('true matches lines where the field is missing (NULL); an empty string is not NULL.'),
  isNotNull: z
    .boolean()
    .optional()
    .describe(
      'true matches lines where the field is not NULL (an empty string counts as a value).'
    ),
});

const searchFilters = z
  .object({
    format_version: searchFilterCondition.describe('Filter on the format version (FVxxxx).'),
    format: searchFilterCondition.describe('Filter on the message format, e.g. UTILMD.'),
    pruefidentifikator: searchFilterCondition.describe('Filter on the Prüfidentifikator.'),
    description: searchFilterCondition.describe('Filter on the description of the AHB.'),
    segmentgroup_key: searchFilterCondition.describe('Filter on the segment group key.'),
    segment_code: searchFilterCondition.describe('Filter on the segment code.'),
    data_element: searchFilterCondition.describe('Filter on the data element.'),
    qualifier: searchFilterCondition.describe('Filter on the qualifier.'),
    line_ahb_status: searchFilterCondition.describe(
      'Filter on the AHB status of the line (e.g. Muss, Soll, Kann, or a Bedingung expression).'
    ),
    line_name: searchFilterCondition.describe('Filter on the line name.'),
    bedingung: searchFilterCondition.describe('Filter on the Bedingung of the line.'),
    sender: searchFilterCondition.describe(
      'Filter on the sender role (virtual direction field). Only `in` is supported here; values from list_directions.'
    ),
    empfaenger: searchFilterCondition.describe(
      'Filter on the receiver role (virtual direction field). Only `in` is supported here; values from list_directions.'
    ),
  })
  .partial();

/**
 * Register all AHB tools on an `McpServer`. Handlers are registered inline so the SDK
 * infers each handler's argument types directly from its zod `inputSchema` — args are
 * fully typed (e.g. `pruefi: string`), with no stringly-typed access and no casts.
 */
export function registerAhbTools(server: McpServer, services: McpServices): void {
  // Resolved here, not at import time, so the Bedingungsbaum URL is read after the process
  // environment is fully loaded regardless of module system. See `bedingung-hint.ts`.
  const bedingungJumpHint = buildBedingungJumpHint();
  const links = createLinkBuilder();

  server.registerTool(
    'get_ahb',
    {
      title: 'Get AHB',
      description:
        'Retrieve a single Anwendungshandbuch (AHB) as JSON for a Prüfidentifikator in a ' +
        'given format version. ' +
        EBD_JUMP_HINT +
        ' ' +
        bedingungJumpHint +
        ' ' +
        LINKS_DESCRIPTION +
        ' The result also carries link_templates.bedingungsbaum, a URL with the placeholder ' +
        '{expression}: replace it by the URL-encoded ahb_expression of a line (encode it once) ' +
        'and give the link to the user.',
      inputSchema: {
        formatVersion: z.string().describe(FORMAT_VERSION_DESC),
        pruefi: z.string().describe(PRUEFI_DESC),
      },
      annotations: { ...READ_ONLY, title: 'Get AHB' },
    },
    async ({ formatVersion, pruefi }) =>
      toToolResult(async () => {
        const result = await services.ahb.getAhb(pruefi, formatVersion, 'json');
        return withAhbLinks(
          withoutIdPaths(result.content as Ahb),
          result.formatVersion,
          pruefi,
          links
        );
      })
  );

  server.registerTool(
    'search_ahb_lines',
    {
      title: 'Search AHB lines',
      description:
        'Full-text and filtered search across AHB lines of all format versions. Supports ' +
        'pagination, sorting, and per-field filters (eq/neq/contains/startsWith/endsWith/in/' +
        'isNull/isNotNull), including the virtual sender/empfaenger direction fields.',
      inputSchema: {
        q: z
          .string()
          .describe(
            'Full-text query. Without * this is a substring match. A * makes the match prefix-anchored: text before the first * must be at the start of the field, * matches any text between segments, and text after the final segment may follow (for example, Änderung*TR matches values that start with Änderung and contain TR afterwards). Use an empty string to match all lines.'
          ),
        page: z.number().int().min(1).describe('1-based page number.'),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(MAX_SEARCH_PAGE_SIZE)
          .describe(
            `Results per page (1–${MAX_SEARCH_PAGE_SIZE}). A larger value is rejected, not capped; page through the result with "page" and compare "total".`
          ),
        sort: z
          .array(
            z.object({
              field: z.string().describe('Field to sort by, e.g. "format_version".'),
              direction: z
                .enum(['asc', 'desc'])
                .optional()
                .describe('Sort direction: asc or desc.'),
            })
          )
          .describe('Sort order; may be an empty array.'),
        filters: searchFilters.optional().describe('Optional per-field filter conditions.'),
      },
      annotations: { ...READ_ONLY, title: 'Search AHB lines' },
    },
    async ({ q, page, pageSize, sort, filters }) =>
      toToolResult(() => {
        const payload: SearchPayload = { q, page, pageSize, sort, filters };
        return services.ahb.searchAhbLines(payload);
      })
  );

  server.registerTool(
    'search_bedingung_usage',
    {
      title: 'Search Bedingung usage',
      description:
        'Where is an AHB condition (Bedingung) used? Lists, per Prüfidentifikator, the AHB lines ' +
        'whose status expression uses the condition, e.g. "where is [931] used?". Resolves use ' +
        'through packages ([nnPn]) and UB conditions ([UBn]) transitively: `via` lists the ways ' +
        'a line reaches the condition, null meaning direct use and e.g. "UB1" meaning use through ' +
        'condition [UB1]. Results can be large: at most `limit` lines are returned (default 200); ' +
        'if `truncated` is true, `totalLines` tells how many lines match, so narrow the search ' +
        "with `pruefi` or `format`. Each line's expression is in `lineAhbStatus`. " +
        bedingungJumpHint +
        ' ' +
        LINKS_DESCRIPTION +
        ' links cover the formats of the returned lines; narrow the search with format to get all. ' +
        'links.app is the page that shows the same answer to a human. Without it (several ' +
        'formats, or none in the result), link_templates.app has the placeholder {format}: ' +
        'fill it only with a format you know for the Prüfidentifikator, else call again with format; never guess.',
      inputSchema: {
        formatVersion: z.string().describe(FORMAT_VERSION_DESC),
        bedingung: z
          .string()
          .describe(
            'One condition key, with or without brackets: a condition ("931", "[931]"), a package ' +
              '("2P", or with cardinality as in the AHB, "[2P0..1]") or a UB condition ("UB1"); ' +
              'whitespace is ignored and letters are case-insensitive. Whole expressions are rejected.'
          ),
        format: z
          .string()
          .optional()
          .describe('Optional format filter, plain (e.g. "UTILMD") or detailed (e.g. "UTILMDS").'),
        pruefi: z
          .string()
          .optional()
          .describe('Optional ' + PRUEFI_DESC),
        limit: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe(
            'Maximum number of AHB lines to return (1–1000, default 200); the result reports totalLines and truncated.'
          ),
      },
      annotations: { ...READ_ONLY, title: 'Search Bedingung usage' },
    },
    async ({ formatVersion, bedingung, format, pruefi, limit }) =>
      toToolResult(async () =>
        withUsageLinks(
          await services.bedingungUsage.searchBedingungUsage({
            formatVersion,
            bedingung,
            format,
            pruefi,
            limit,
          }),
          format,
          links
        )
      )
  );

  server.registerTool(
    'get_ahb_diff',
    {
      title: 'Get AHB diff',
      description:
        'Line-level diff of one Prüfidentifikator between two format versions (added / ' +
        'deleted / modified / unchanged lines with old and new values). ' +
        EBD_JUMP_HINT +
        ' ' +
        bedingungJumpHint +
        ' ' +
        LINKS_DESCRIPTION,
      inputSchema: {
        pruefi: z.string().describe(PRUEFI_DESC),
        formatVersionNew: z.string().describe('Newer ' + FORMAT_VERSION_DESC),
        formatVersionOld: z.string().describe('Older ' + FORMAT_VERSION_DESC),
      },
      annotations: { ...READ_ONLY, title: 'Get AHB diff' },
    },
    async ({ pruefi, formatVersionNew, formatVersionOld }) =>
      toToolResult(async () =>
        withDiffLinks(
          await services.ahbDiff.getDiff(pruefi, formatVersionNew, formatVersionOld),
          links
        )
      )
  );

  server.registerTool(
    'get_ahb_diff_summary',
    {
      title: 'Get AHB diff summary',
      description:
        'Per-Prüfidentifikator change counts (added / deleted / modified) between two ' +
        'format versions.',
      inputSchema: {
        formatVersionNew: z.string().describe('Newer ' + FORMAT_VERSION_DESC),
        formatVersionOld: z.string().describe('Older ' + FORMAT_VERSION_DESC),
      },
      annotations: { ...READ_ONLY, title: 'Get AHB diff summary' },
    },
    async ({ formatVersionNew, formatVersionOld }) =>
      toToolResult(() => services.ahbDiff.getSummary(formatVersionNew, formatVersionOld))
  );

  server.registerTool(
    'list_format_versions',
    {
      title: 'List format versions',
      description: 'List all available EDIFACT format versions (e.g. FV2410).',
      annotations: { ...READ_ONLY, title: 'List format versions' },
    },
    async () => toToolResult(() => services.metadata.listFormatVersions())
  );

  server.registerTool(
    'list_formate',
    {
      title: 'List formats',
      description: 'List all available EDIFACT formats (e.g. UTILMD, MSCONS).',
      annotations: { ...READ_ONLY, title: 'List formats' },
    },
    async () => toToolResult(() => services.metadata.listFormate())
  );

  server.registerTool(
    'list_directions',
    {
      title: 'List direction values',
      description: 'List the distinct sender and empfaenger (recipient) direction values.',
      annotations: { ...READ_ONLY, title: 'List direction values' },
    },
    async () => toToolResult(() => services.metadata.listDirections())
  );

  server.registerTool(
    'get_datenstand',
    {
      title: 'Get Datenstand',
      description: 'Get the latest Veröffentlichungsdatum (publication date) of the data set.',
      annotations: { ...READ_ONLY, title: 'Get Datenstand' },
    },
    async () => toToolResult(() => services.metadata.getDatenstand())
  );

  server.registerTool(
    'list_pruefis_by_format_version',
    {
      title: 'List Prüfidentifikatoren by format version',
      description:
        'List all Prüfidentifikatoren (with descriptions) available in a given format version.',
      inputSchema: {
        formatVersion: z.string().describe(FORMAT_VERSION_DESC),
      },
      annotations: { ...READ_ONLY, title: 'List Prüfidentifikatoren by format version' },
    },
    async ({ formatVersion }) =>
      toToolResult(() => services.metadata.listPruefisByFormatVersion(formatVersion))
  );
}

/**
 * The AHB lines' `id_path` serves the web UI (segment group brackets, links to single lines);
 * MCP clients get the AHB
 * without it, without spending tokens on it.
 */
function withoutIdPaths(ahb: Ahb): Ahb {
  if (!Array.isArray(ahb?.lines)) return ahb;
  return {
    ...ahb,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    lines: ahb.lines.map(({ id_path, ...line }) => line),
  };
}
