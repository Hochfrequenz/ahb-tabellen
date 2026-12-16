/**
 * Which format versions the EBD app has data for, shared by the EBD links of the web tables
 * (frontend) and of the MCP results (server). No Angular imports: the server compiles it too.
 */

/**
 * Format versions the EBD app has no data for: it drops them at build time and from its version
 * list, so a link would open an empty page. Source: `EXCLUDED_FORMAT_VERSIONS` in
 * `src/server/excluded-format-versions.ts` and `src/lib/data/retired-ebds.js` of
 * Hochfrequenz/entscheidungsbaumdiagramme (FV2204 is only in the latter; it has no data there either).
 */
const EBD_UNSUPPORTED_FORMAT_VERSIONS: readonly string[] = [
  'FV2104',
  'FV2110',
  'FV2204',
  'FV2210',
  'FV2304',
  'FV2310',
];

export function hasEbdData(formatVersion: string): boolean {
  return !EBD_UNSUPPORTED_FORMAT_VERSIONS.includes(formatVersion);
}
