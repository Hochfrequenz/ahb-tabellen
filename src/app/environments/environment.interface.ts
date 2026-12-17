export interface EnvironmentInterface {
  isProduction: boolean;
  apiUrl: string;
  bedingungsbaumBaseUrl: string;
  ebdBaseUrl: string;
  fristenkalenderBaseUrl: string;
  /**
   * MaKo-Prozesse is planned under https://mako-prozesse.hochfrequenz.app (ADR-0007 in
   * Hochfrequenz/hf-apps-collection) but not live yet, in any environment (see
   * https://github.com/Hochfrequenz/mako_prozesse/issues/65). Re-check once it is.
   */
  makoProzesseBaseUrl: string;
  auth0Domain: string;
  auth0ClientId: string;
  /** Auth0 API identifier to request access tokens for (= the backend's `MCP_AUTH0_AUDIENCE`). */
  auth0Audience?: string;
  // Microsoft Entra ID (second, independent login provider — see #951). `entraScopes` are the OIDC
  // login scopes; the API access token is requested separately via `entraApiScope`. The client id / tenant
  // are provisioned by the Pulumi `azuread` app registration (follow-up).
  entraClientId: string;
  entraAuthority: string; // https://login.microsoftonline.com/{tenantId}
  entraScopes: string[];
  /** Entra scope to request API access tokens for, e.g. `api://<mcp-app-client-id>/access_as_user`. */
  entraApiScope?: string;
  baseUrl: string;
  allowSearchIndexing: boolean;
  enablePruefiComparison: boolean;
  /** MIG structure view; needs a database with MIG data (the AHB-only one has none). */
  enableMigView: boolean;
  /**
   * Website id of the self-hosted Umami reach measurement (`analytics.hochfrequenz.app`).
   * Deliberately runtime-only (`APP_UMAMI_WEBSITE_ID`): no environment file compiles a value in, so
   * the measurement stays off until a deployment sets it. See `core/analytics/umami.ts`.
   */
  umamiWebsiteId?: string;
}
