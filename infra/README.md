# Pulumi: Microsoft Entra ID app registrations

The app runs in the Compose stacks of
[hf-apps-collection](https://github.com/Hochfrequenz/hf-apps-collection). This Pulumi program
(TypeScript) manages only the Microsoft Entra ID app registrations behind Microsoft sign-in and
the Copilot 365 agent's access to the MCP endpoint (see #951). The former Azure App Service
hosting is gone.

There is one stack, `stage`. Production has no Entra registration yet (see #1095).

## What it creates

1. **MCP resource app** (`ahb-tabellen-mcp-<environment>`): exposes the delegated
   `api://<clientId>/access_as_user` scope and issues **v2** access tokens. For v2 tokens the
   token `aud` the backend validates is this app's **client id (GUID)**, not the
   `api://<clientId>` URI. That URI is only what clients request as the scope.
2. **SPA app** (`ahb-tabellen-spa-<environment>`): the Microsoft login of the frontend. Its
   redirect URIs come from the `spaRedirectUris` config list.

Both get a service principal.

> [!WARNING]
> `spaRedirectUris` is the **complete** list. A redirect URI added by hand in the Entra portal is
> removed by the next `pulumi up`. Add it to `Pulumi.<stack>.yaml` instead.
>
> Don't rename the resources in `index.ts`: a new logical name replaces the app registration,
> which gives it a new client id and breaks every deployment that uses it.

## Prerequisites

- [Pulumi](https://www.pulumi.com/docs/get-started/install/), [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli), [Node.js](https://nodejs.org/)
- `npm install` in this directory
- `pulumi login`
- `az login` as a user or service principal with **Directory-write** permissions (for example the
  Graph app role `Application.ReadWrite.OwnedBy`) in the Hochfrequenz tenant. The `azuread`
  provider uses these credentials, or `ARM_*` environment variables.

There is no CI deployment: whoever holds those credentials runs `pulumi up` by hand. Pulumi
Cloud's GitHub app only runs a preview on pull requests (the `ahb-tabellen/stage - preview
deployment` check); push-to-deploy is off. That preview fails while the app has no `azuread`
credentials.

## Change the registrations

```bash
pulumi stack select stage
pulumi preview --refresh --diff   # compare with what is live in Entra first
pulumi up --refresh
```

Always use `--refresh`: it reads the live registrations, so a change made in the portal shows up
in the preview instead of being overwritten silently.

## Wire the outputs into the Compose stack

The stage stack's `.env` in hf-apps-collection takes these values:

| `.env` variable | value |
|---|---|
| `ENTRA_CLIENT_ID` | `pulumi stack output entraSpaClientIdOutput` |
| `ENTRA_AUTHORITY` | `https://login.microsoftonline.com/` + `pulumi stack output entraTenantIdOutput` |
| `MCP_ENTRA_TENANT_ID` | `pulumi stack output entraTenantIdOutput` |
| `MCP_ENTRA_AUDIENCE` | `pulumi stack output entraMcpResourceClientIdOutput` |
| `APP_ENTRA_API_SCOPE` | `api://<entraMcpResourceClientIdOutput>/access_as_user` |

## Add a stack (for example production)

```bash
pulumi stack init prod
pulumi config set environment production
pulumi config set --path 'spaRedirectUris[0]' https://ahb-tabellen.hochfrequenz.app/auth/msal-callback
pulumi up
```

Then set the outputs in that stack's `.env` as above.
