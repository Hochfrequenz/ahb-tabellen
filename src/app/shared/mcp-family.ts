/**
 * The family of Hochfrequenz apps that offer an MCP server, in display order. The same constant
 * (same names, same order) exists in all five frontends. All URLs are production URLs, also on stage.
 */
export interface McpFamilyEntry {
  slug: string;
  displayName: string;
  label: string;
  mcpUrl: string;
  webUrl: string;
  /** `webUrl` + `/mcp-info` */
  infoUrl: string;
}

/** Public client id of the Auth0 application "Cursor", ADR-0030 in hf-apps-collection. Not a secret; the same for all five servers. */
export const CURSOR_CLIENT_ID = 'tpc_4u7VWpmW1MvEzjj9TcddvJ';

/** Public client id of the Auth0 application "Gemini CLI", ADR-0030 in hf-apps-collection. Not a secret; the same for all five servers. */
export const GEMINI_CLIENT_ID = 'tpc_nghn67UJpqKMKyipVULuX3';

/** Callback registered for the Auth0 application "Gemini CLI"; Gemini CLI honours it as `redirectUri` in the oauth block. */
export const GEMINI_REDIRECT_URI = 'http://localhost:7777/oauth/callback';

export const OWN_SLUG = 'ahb-tabellen';

export const MCP_FAMILY: readonly McpFamilyEntry[] = [
  {
    slug: 'ahb-tabellen',
    displayName: 'AHB-Tabellen',
    label: 'AHB-Tabellen',
    mcpUrl: 'https://ahb-tabellen.hochfrequenz.app/mcp',
    webUrl: 'https://ahb-tabellen.hochfrequenz.app',
    infoUrl: 'https://ahb-tabellen.hochfrequenz.app/mcp-info',
  },
  {
    slug: 'fristenkalender',
    displayName: 'Fristenkalender',
    label: 'Fristenkalender',
    mcpUrl: 'https://fristenkalender-api.hochfrequenz.app/mcp',
    webUrl: 'https://fristenkalender.hochfrequenz.app',
    infoUrl: 'https://fristenkalender.hochfrequenz.app/mcp-info',
  },
  {
    slug: 'bedingungsbaum',
    displayName: 'Bedingungsbaum',
    label: 'Bedingungsbaum',
    mcpUrl: 'https://ahbicht.hochfrequenz.app/mcp',
    webUrl: 'https://bedingungsbaum.hochfrequenz.app',
    infoUrl: 'https://bedingungsbaum.hochfrequenz.app/mcp-info',
  },
  {
    slug: 'ebd',
    displayName: 'Entscheidungsbaumdiagramme',
    label: 'EBD',
    mcpUrl: 'https://ebd.hochfrequenz.app/mcp',
    webUrl: 'https://ebd.hochfrequenz.app',
    infoUrl: 'https://ebd.hochfrequenz.app/mcp-info',
  },
  {
    slug: 'mako-prozesse',
    displayName: 'MaKo-Prozesse',
    label: 'MaKo-Prozesse',
    mcpUrl: 'https://mako-prozesse.hochfrequenz.app/mcp',
    webUrl: 'https://mako-prozesse.hochfrequenz.app',
    infoUrl: 'https://mako-prozesse.hochfrequenz.app/mcp-info',
  },
];

/** The MCP endpoint of the environment the user is on (prod or stage): `/mcp` on the origin the app is served from. */
export function ownMcpUrl(): string {
  return `${window.location.origin}/mcp`;
}
