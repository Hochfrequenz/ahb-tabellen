import * as pulumi from "@pulumi/pulumi";
import * as azuread from "@pulumi/azuread";

// Microsoft Entra ID app registrations for AHB-Tabellen.
//
// The app itself runs in the Compose stacks of Hochfrequenz/hf-apps-collection. The former Azure
// App Service hosting is gone; this program only manages the two app registrations behind
// Microsoft (Entra) sign-in and the Copilot 365 agent's access to the MCP endpoint:
//   (1) an MCP *resource* app exposing the delegated `access_as_user` scope (v2 access tokens),
//       whose client id is the audience the backend validates (MCP_ENTRA_AUDIENCE), and
//   (2) a *SPA* app whose client id the frontend uses (ENTRA_CLIENT_ID in the Compose stack).
// The azuread provider must be authenticated with Directory-write permissions in the
// Hochfrequenz tenant; see infra/README.md.
//
// The logical resource names below are part of the Pulumi state. Changing them replaces the app
// registrations, which gives them new client ids and breaks every deployment that uses them.

const config = new pulumi.Config();

const environment = config.require("environment");

// Every URL the SPA may return to after sign-in. This is the complete list: any redirect URI
// added by hand in the Entra portal is removed by the next `pulumi up`.
const spaRedirectUris = config.requireObject<string[]>("spaRedirectUris");
if (!Array.isArray(spaRedirectUris) || spaRedirectUris.length === 0) {
    throw new Error("spaRedirectUris must list at least one redirect URI.");
}
for (const uri of spaRedirectUris) {
    let url: URL;
    try {
        url = new URL(uri);
    } catch {
        throw new Error(`spaRedirectUris: "${uri}" is not an absolute URL.`);
    }
    const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalhost)) {
        throw new Error(`spaRedirectUris: "${uri}" must use https (http only for localhost).`);
    }
}

// Stable identifier for the exposed delegated scope — must not change across deploys.
const ACCESS_AS_USER_SCOPE_ID = "6b3f8f7a-6c1e-4c9a-9b2d-9e0a1f2b3c4d";

// (1) MCP resource server app: exposes api://<clientId>/access_as_user, issues v2 tokens.
const mcpApp = new azuread.Application(`ahb-tabellen-mcp-${environment}`, {
    displayName: `ahb-tabellen-mcp-${environment}`,
    signInAudience: "AzureADMyOrg", // single tenant
    api: {
        requestedAccessTokenVersion: 2,
        oauth2PermissionScopes: [{
            id: ACCESS_AS_USER_SCOPE_ID,
            value: "access_as_user",
            type: "User",
            enabled: true,
            adminConsentDisplayName: "Access AHB-Tabellen MCP",
            adminConsentDescription: "Allow the app to access the AHB-Tabellen MCP tools as the signed-in user.",
            userConsentDisplayName: "Access AHB-Tabellen MCP",
            userConsentDescription: "Allow the app to access the AHB-Tabellen MCP tools on your behalf.",
        }],
    },
}, {
    // The identifier URI is owned by the ApplicationIdentifierUri resource below. Without this,
    // every `pulumi up --refresh` would see it on the application and remove it again.
    ignoreChanges: ["identifierUris"],
});

// Clients REQUEST the scope api://<clientId>/access_as_user, so the app needs that identifier
// URI. Added as a separate resource to avoid a self-cycle on the application's clientId. Note
// this api:// URI is NOT the token audience the backend validates — see the outputs below.
new azuread.ApplicationIdentifierUri(`ahb-tabellen-mcp-${environment}-uri`, {
    applicationId: mcpApp.id,
    identifierUri: pulumi.interpolate`api://${mcpApp.clientId}`,
});

new azuread.ServicePrincipal(`ahb-tabellen-mcp-${environment}-sp`, {
    clientId: mcpApp.clientId,
});

// (2) SPA app registration: gating-only login, so no API permission is required here.
const spaApp = new azuread.Application(`ahb-tabellen-spa-${environment}`, {
    displayName: `ahb-tabellen-spa-${environment}`,
    signInAudience: "AzureADMyOrg",
    singlePageApplication: {
        redirectUris: spaRedirectUris,
    },
});
new azuread.ServicePrincipal(`ahb-tabellen-spa-${environment}-sp`, {
    clientId: spaApp.clientId,
});

// Values for the Compose stack's .env in Hochfrequenz/hf-apps-collection.
// The tenant is the one the azuread provider is signed in to, so it always matches the tenant
// the registrations were created in.
export const entraTenantIdOutput = azuread.getClientConfigOutput().tenantId;
// → ENTRA_CLIENT_ID (ENTRA_AUTHORITY is https://login.microsoftonline.com/<entraTenantIdOutput>)
export const entraSpaClientIdOutput = spaApp.clientId;
// → MCP_ENTRA_AUDIENCE. For v2 access tokens the token `aud` is this client-id GUID, NOT the
// api://<clientId> URI, which is only what clients request as the scope
// (APP_ENTRA_API_SCOPE = api://<this>/access_as_user).
export const entraMcpResourceClientIdOutput = mcpApp.clientId;
