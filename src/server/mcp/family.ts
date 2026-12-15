/**
 * The family of Hochfrequenz MCP servers. The only place in this repo's server code that holds
 * the sibling URLs; every "Not here:" clause sent to clients is built from it.
 */
export interface McpFamilyMember {
  readonly slug: string;
  readonly displayName: string;
  readonly mcpUrl: string;
  readonly signatureTool: string;
}

export const MCP_FAMILY = [
  {
    slug: 'ahb-tabellen',
    displayName: 'AHB-Tabellen',
    mcpUrl: 'https://ahb-tabellen.hochfrequenz.app/mcp',
    signatureTool: 'get_ahb',
  },
  {
    slug: 'fristenkalender',
    displayName: 'Fristenkalender',
    mcpUrl: 'https://fristenkalender-api.happyfield-64ecc075.westeurope.azurecontainerapps.io/mcp',
    signatureTool: 'add_working_days',
  },
  {
    slug: 'bedingungsbaum',
    displayName: 'Bedingungsbaum',
    mcpUrl: 'https://ahbicht.hochfrequenz.app/mcp',
    signatureTool: 'parse_expression',
  },
  {
    slug: 'ebd',
    displayName: 'Entscheidungsbaumdiagramme',
    mcpUrl: 'https://ebd.hochfrequenz.app/mcp',
    signatureTool: 'get_ebd',
  },
  {
    slug: 'mako-prozesse',
    displayName: 'MaKo-Prozesse',
    mcpUrl: 'https://mako-prozesse.hochfrequenz.app/mcp',
    signatureTool: 'search_processes',
  },
] as const satisfies readonly McpFamilyMember[];

export type McpFamilySlug = (typeof MCP_FAMILY)[number]['slug'];

function member(slug: McpFamilySlug): McpFamilyMember {
  const found = MCP_FAMILY.find(m => m.slug === slug);
  if (!found) {
    throw new Error(`Unknown MCP family member: ${slug}`);
  }
  return found;
}

/** `<Display name> (<signature tool>, <MCP URL>)` */
export function familyReference(slug: McpFamilySlug): string {
  const m = member(slug);
  return `${m.displayName} (${m.signatureTool}, ${m.mcpUrl})`;
}

/** One clause of a `Not here:` block: `<topic> → <Display name> (<signature tool>, <MCP URL>)`. */
export function notHereClause(topic: string, slug: McpFamilySlug): string {
  return `${topic} → ${familyReference(slug)}`;
}

/** A `Not here:` paragraph: `Not here: <clause>; <clause>.` */
export function notHere(clauses: readonly string[]): string {
  return `Not here: ${clauses.join('; ')}.`;
}
