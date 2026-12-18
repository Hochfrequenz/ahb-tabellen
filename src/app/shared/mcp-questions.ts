/**
 * The one question the MCP panel offers to copy (Hochfrequenz/hf-apps-collection#72). The wording
 * lives here so it can be changed in one place; it is answerable by this app's MCP server alone.
 * Built in the browser from the URL, never sent anywhere.
 */

export const MCP_QUESTION_DEFAULT =
  'Was hat sich bei 55001 mit der aktuellen Formatversion geändert?';

/** The three example questions on the `/mcp-info` page (Hochfrequenz/hf-apps-collection#93). */
export const MCP_QUESTIONS = [
  MCP_QUESTION_DEFAULT,
  'Welche Segmente sind bei 55001 Muss-Felder?',
  'In welchen Prüfidentifikatoren wird die Bedingung [4] verwendet?',
] as const;

const PRUEFI = /^\d{5}$/;
export const FORMAT_VERSION = /^FV\d{4}$/;

function question(pruefi: string, formatVersion: string): string {
  const fv = formatVersion === 'current' ? 'der aktuellen Formatversion' : formatVersion;
  return `Was hat sich bei ${pruefi} mit ${fv} geändert?`;
}

function isFormatVersion(value: string | null | undefined): value is string {
  return !!value && (value === 'current' || FORMAT_VERSION.test(value));
}

/**
 * `/ahb/{fv}/{pruefi}` and `/compare/{pruefi}?fv-new={fv}` name a Prüfidentifikator (and a
 * Formatversion); everywhere else, and for values of another shape, the general question.
 */
export function mcpQuestionForUrl(routerUrl: string): string {
  let url: URL;
  try {
    url = new URL(routerUrl, 'http://localhost');
  } catch {
    return MCP_QUESTION_DEFAULT;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (
    parts[0] === 'ahb' &&
    parts.length === 3 &&
    isFormatVersion(parts[1]) &&
    PRUEFI.test(parts[2])
  ) {
    return question(parts[2], parts[1]);
  }
  const fvNew = url.searchParams.get('fv-new');
  if (
    parts[0] === 'compare' &&
    parts.length === 2 &&
    PRUEFI.test(parts[1]) &&
    isFormatVersion(fvNew)
  ) {
    return question(parts[1], fvNew);
  }
  return MCP_QUESTION_DEFAULT;
}
