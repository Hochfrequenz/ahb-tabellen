import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpServices, createMcpServices } from './services';
import { registerAhbTools } from './tools';
import { notHere, notHereClause } from './family';

export const MCP_SERVER_NAME = 'ahb-tabellen';

export const MCP_SERVER_TITLE = 'AHB-Tabellen';
export const MCP_WEBSITE_URL = 'https://ahb-tabellen.hochfrequenz.app';

export const MCP_SERVER_INSTRUCTIONS = [
  'Answers questions about AHB tables (Anwendungshandbücher) per Prüfidentifikator and format version: line search, Bedingung usage and version diffs.',
  'Start with get_ahb for one Prüfidentifikator, list_pruefis_by_format_version to find a Prüfidentifikator, search_ahb_lines for text search, search_bedingung_usage for "where is [931] used", get_ahb_diff for changes.',
  notHere([
    notHereClause('evaluating a Bedingung expression such as [2] ∧ [3]', 'bedingungsbaum'),
    notHereClause('decision tree behind an ebd_key', 'ebd'),
    notHereClause('processes that use a Prüfidentifikator', 'mako-prozesse'),
  ]),
  'formatVersion accepts FVxxxx, current or a date (YYYY-MM-DD).',
].join('\n\n');

/**
 * Build an `McpServer` with all AHB tools registered against the given services.
 * A fresh instance is cheap; the HTTP layer builds one per request in stateless mode.
 */
export function buildMcpServer(
  services: McpServices = createMcpServices(),
  version = '0.0.0'
): McpServer {
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      title: MCP_SERVER_TITLE,
      version,
      websiteUrl: MCP_WEBSITE_URL,
      icons: [
        {
          src: `${MCP_WEBSITE_URL}/assets/favicon/hf_logo_192x192.png`,
          mimeType: 'image/png',
          sizes: ['192x192'],
        },
      ],
    },
    { instructions: MCP_SERVER_INSTRUCTIONS }
  );
  registerAhbTools(server, services);
  return server;
}
