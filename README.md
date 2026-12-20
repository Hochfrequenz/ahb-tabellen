# AHB-Tabellen Web Application

## ℹ️ Overview

### Production

You can access the **prod** version of the application on [ahb-tabellen.hochfrequenz.app](https://ahb-tabellen.hochfrequenz.app).

### Stage

You can access the **stage** version of the application on [ahb-tabellen-stage.hochfrequenz.app](https://ahb-tabellen-stage.hochfrequenz.app).

This is our test environment where we deploy the latest changes to test them before deploying them to production.

### 🏛 Architecture

The AHB tables application follows a simple but effective architecture for processing and displaying Anwendungshandbücher (AHB) data:

1. **Data Source**: The process begins with XML files from edi@energy, which contain the official AHB specifications.
2. **Data Processing**: Our Python package `fundamend` processes these XML files, extracting and structuring the data into a SQLite database format.
3. **Web Application**: The AHB tables web application reads directly from the SQLite database to display the structured AHB information to users.

This architecture ensures data consistency and provides a reliable way to access and display AHB information.

```mermaid
flowchart TD
    A("edi@energy:
    XML files") -->|fundamend| B("SQLite Database")
    B -->|read| C("AHB-Tabellen
    web application")
```

### 📂 Project Structure

This is an API first application.
Whenever you want to change something in between frontend and backend, start by changing the [OpenAPI spec](openapi.yml) first and continue from there (`npm run ng-openapi-gen`).

```plaintext
.
├── src/
    ├── app/
        ├── core/
            └── api/              # API config files
        ├── environments/         # config files for dev/stage/prod
        ├── features/             # AHB and landingpage related views and components
        └── shared/               # global components (header, footer, logo, etc.)
    ├── assets/                   # logo, favicon, etc.
    ├── server/
        ├── controller/           # thin HTTP adapters: parse request → call service → serialize response
        ├── service/              # transport-agnostic business logic (shared by the REST API and the MCP server)
        ├── mcp/                  # Model Context Protocol server (Streamable HTTP) exposing the services as tools
        ├── infrastructure/       # API routing, database access, error handling
        └── repository/           # CRUD / query operations against the SQLite database
    ├── index.html                # entry point for the angular web application
    ├── main.ts                   # bootstraps the angular web application
    ├── server.ts                 # sets up backend server
    └── styles.scss               # imports Tailwind base styles, component styles and utility classes
└── ⚙️ <several config files>
```

## ⚙️ Setup

Make sure you have the latest version of [node.js](https://nodejs.org/en) installed (for instance via the [node version manager](https://github.com/nvm-sh/nvm) `nvm`).

Download and install [Angular CLI](https://v17.angular.io/cli) using the `npm` package manager (comes with node.js):

```bash
$ npm install -g @angular/cli
```

[**Windows**] Add node.js to your PATH environment variable:

- run `$ npm config get prefix` to retrieve the directory where npm will install global packages (e.g. `C:\Program Files\nodejs`)
- open "Edit the system environment variables" and navigate to "Environment Variables" -> "System Variables" -> "Path"
- edit "Path" and add the node.js directory path
- restart your PC and check if Angular CLI has been installed successfully by running `$ ng --version`

> [!NOTE]
> Be sure to run `$ npm ci` during the initial setup to install all required dependencies.

### Getting the database 🗄️

> [!IMPORTANT]
> The application needs the SQLite database to do anything useful. It is **not** part of this
> repository and **not** part of the container image — it is roughly 1.1 GB, and it is built from
> XML that Hochfrequenz pays for.

Download `ahb_<commithash>.db.7z` from the latest release of the private
[xml-migs-and-ahbs](https://github.com/Hochfrequenz/xml-migs-and-ahbs/releases) repository, unpack
it, and put it at `src/server/data/ahb.db`. That path is gitignored and is where both `npm run
start` and the local Docker setup expect it; set `AHB_DB_PATH` to keep it somewhere else.

The release also carries an encrypted `ahb_<commithash>.db.encrypted.7z`; the password is in the
Hochfrequenz 1Password vault
([link](https://start.1password.com/open/i?a=F35NURJ4PFGOPBA77PR66C5P4I&v=vjgfwz7dg5wg656rfpvadetrqy&i=grnjb4hn6ipcau4bqe43rkuwnq&h=hochfrequenz.1password.com)).
For local work the unencrypted archive is simpler. If you have access to neither repository nor
vault, ask a teammate.

### Starting the app via Docker 🐋

Create an `.env` file in the root directory and paste the contents of the `.example.env` file.

While having [Docker Desktop](https://www.docker.com/products/docker-desktop/) up and running,
start the container using

```bash
$ docker compose up -d --build
```

and navigate to `http://localhost:4000/`.

This builds and runs the same image that is deployed: the Angular bundle and the Express server
are compiled **into the image**, so the container starts in seconds and serves immediately. Your
local `src/server/data/ahb.db` is bind-mounted read-only at `/data/ahb.db`; the deployed stacks
get the same file from a published data image instead (see
[Update the database](#update-the-database)).

### Starting the app using Angular CLI

To start a dev server, run

```bash
$ ng serve
```

and navigate to `http://localhost:4200/`.
The application will automatically reload if you change any of the source files.

In order to start both the dev server as well as the server-side watch process to access the blob storage, run

```shell
$ npm run start
```

For further commands, refer to the scripts located in `package.json`.

## 🛠️ Build & Development

### Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

### Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

### Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

### Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

### OpenAPI Specification Generation

Run `npm run ng-openapi-gen` to generate the OpenAPI specification and related TypeScript interfaces.
This command will update the API client code based on the OpenAPI specification.

## 🤖 MCP Server

The backend also exposes the same AHB features as a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server, so AI assistants can query the data as tools. It runs over **Streamable HTTP** on the same Express server, mounted at **`/mcp`**, and delegates to the same `src/server/service/` layer as the REST API.

### Available tools

All tools are read-only:

| Tool                             | Description                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_ahb`                        | Retrieve a single AHB (JSON) by format version + Prüfidentifikator. Results carry a `links` object with ready-made URLs; give them to the user unchanged. They also carry `link_templates.bedingungsbaum`, a URL with the placeholder `{expression}`: replace it by the URL-encoded `ahb_expression` of a line.                                |
| `search_ahb_lines`               | Full-text / filtered, paginated search; `Änderung*TR` matches a prefix and later text                                                                                                                                                                                                                                                          |
| `search_bedingung_usage`         | Where is a condition (e.g. `[931]`) used? Direct and via packages / UB conditions. Results carry `links.app` (the page "Verwendung einer Bedingung") when the format is known, otherwise `link_templates.app` with the placeholder `{format}` (fill it only with a known format, never guess); `links` cover the formats of the returned lines |
| `get_ahb_diff`                   | Line-level diff of one Prüfidentifikator between two format versions. Results carry a `links` object with ready-made URLs; give them to the user unchanged.                                                                                                                                                                                    |
| `get_ahb_diff_summary`           | Per-Prüfidentifikator change counts between two format versions                                                                                                                                                                                                                                                                                |
| `list_format_versions`           | List all EDIFACT format versions (e.g. `FV2410`)                                                                                                                                                                                                                                                                                               |
| `list_formate`                   | List all EDIFACT formats (e.g. `UTILMD`, `MSCONS`)                                                                                                                                                                                                                                                                                             |
| `list_directions`                | List distinct sender / empfaenger direction values                                                                                                                                                                                                                                                                                             |
| `get_datenstand`                 | Latest publication date (Veröffentlichungsdatum) of the data set                                                                                                                                                                                                                                                                               |
| `list_pruefis_by_format_version` | List all Prüfidentifikatoren in a format version                                                                                                                                                                                                                                                                                               |

### Endpoints

- `POST /mcp` — MCP Streamable HTTP endpoint (stateless; use `POST`)
- `GET /.well-known/oauth-protected-resource/mcp` — OAuth Protected Resource Metadata ([RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728)), only when auth is enabled

### Authentication

The MCP endpoint is a **dual-issuer** OAuth resource server. It accepts `Bearer` access tokens from **Auth0** (OAuth 2.1) and/or **Microsoft Entra ID** — a token is accepted if it is valid for either configured provider. Each request is dispatched to the matching provider by its `iss` claim and then fully validated (signature via JWKS, `iss`, `aud`, `exp`). The RFC 9728 metadata advertises every configured authorization server (Auth0 first, for client back-compat).

Configure via environment variables (see `.example.env`). Configure either provider, both, or neither; setting exactly one variable of a provider throws (fail-closed):

```bash
# Auth0
MCP_AUTH0_ISSUER_BASE_URL=https://auth.hochfrequenz.de/
MCP_AUTH0_AUDIENCE=https://ahb-tabellen.hochfrequenz.app/mcp  # the Auth0 API identifier / canonical MCP URL; comma-separated list allowed

# Microsoft Entra ID (enables a Copilot 365 agent — see below)
MCP_ENTRA_TENANT_ID=<entra-tenant-guid>                       # → issuer https://login.microsoftonline.com/<tenant>/v2.0
MCP_ENTRA_AUDIENCE=<entra-mcp-app-client-id-guid>             # token `aud`: the resource app's client-id GUID (v2 tokens), NOT the api:// scope URI
# MCP_ENTRA_ISSUER=...                                        # optional; overrides the derived v2.0 issuer
# MCP_RESOURCE=...                                            # RFC 9728 resource (endpoint https URL); defaults to the first http(s) provider audience — REQUIRED for an Entra-only deployment
```

Either audience variable takes a **comma-separated list**; a token is accepted when its `aud` matches any entry. That is how a hostname migration works: an audience is an OAuth resource identifier, not a URL clients follow, so no HTTP redirect moves a client off the old one. Accept the old and the new audience together, announce a retirement date, then drop the old entry.

`MCP_RESOURCE` is the RFC 9728 resource the endpoint advertises. It defaults to the first http(s) provider audience, but must be set explicitly for an Entra-only deployment and whenever a provider lists more than one audience; the server refuses to start rather than guess which one is canonical. Set it to the URL clients connect to (MCP clients reject resource metadata from another origin) and to one of the Auth0 audiences (the server warns otherwise). The deployed Compose stacks set it in their `.env` (Hochfrequenz/hf-apps-collection).

If no provider is set, the MCP endpoint runs **unauthenticated** (useful for local development). The REST API is stricter, see below.

### REST API authentication

> [!WARNING]
> **Breaking change:** `/api` used to be public. It now requires a `Bearer` access token; scripts, notebooks and other clients that call it without one get `401` and have to obtain a token as described below.

`/api/*` requires a `Bearer` access token from Auth0 or Entra, validated against the same `MCP_*` configuration as `/mcp`. Public exceptions are `/api/health` (Oh Dear, has its own shared-secret check) and `/api/datenstand`; requests without a valid token get `401`. `/health`, `/version`, `/readiness`, `/config.js` and the static files stay public.

**Authorization is "any valid token":** the guard checks only signature, issuer, audience and expiry, not scopes, roles or the client. Every token issued for the MCP API therefore opens `/api` as well, including tokens of MCP clients registered on the Auth0 tenant (CIMD or pre-registered). This is intended: `/api` serves the same data as `/mcp` and uses the same trust model.

Without a configured `MCP_*` provider the server **refuses to start**, unless `API_AUTH_DISABLED=true` is set (local development and the local compose stack only, never on a deployed stack). The deployment-side steps are tracked in [#1007](https://github.com/Hochfrequenz/ahb-tabellen/issues/1007).

#### Signing in through the web app

The SPA attaches the token automatically. It requests it using two runtime-config values (see `.example.env`), which must match what the backend accepts:

- **Auth0:** `APP_AUTH0_AUDIENCE` must be **exactly one entry** of `MCP_AUTH0_AUDIENCE` (which may be a comma-separated list), normally the canonical one, e.g. `https://ahb-tabellen.hochfrequenz.app/mcp` in production and `https://ahb-tabellen-stage.hochfrequenz.app/mcp` on stage.
- **Microsoft (Entra):** signing in with Microsoft only works against `/api` when the backend has an Entra provider, i.e. **`MCP_ENTRA_TENANT_ID` and `MCP_ENTRA_AUDIENCE` are set**, and the SPA has **`APP_ENTRA_API_SCOPE`** = `api://<one MCP_ENTRA_AUDIENCE entry>/access_as_user`. If any of the three is missing, the Microsoft login itself succeeds but **every `/api` call is answered with `401`**. `APP_ENTRA_CLIENT_ID` / `APP_ENTRA_AUTHORITY` alone (which only enable the login button) are not enough.

If the value for the user's provider is unset, or the user is signed out, no token is sent and the API answers `401`. At startup the server logs a warning when `APP_AUTH0_AUDIENCE` or `APP_ENTRA_API_SCOPE` is set but not accepted by the configured `MCP_*` providers. When a token cannot be renewed silently, the SPA sends the user to sign in again, at most once a minute. When the API rejects a token the SPA sent (`401`), it does the same; if the next `401` follows within five minutes, signing in evidently did not help (e.g. mismatched audiences), so the SPA logs an error and stops redirecting for the rest of the browser tab's session.

#### Machine clients (scripts, services)

A machine client needs an access token from one of the configured providers, for one of the accepted audiences:

- **Auth0 (client-credentials grant, works):** create a _Machine to Machine_ application in the Auth0 tenant and authorize it for the API whose identifier is in `MCP_AUTH0_AUDIENCE` (the MCP API). Then request a token and send it as `Authorization: Bearer <token>`:

  ```bash
  TOKEN=$(curl -s https://auth.hochfrequenz.de/oauth/token \
    -H 'content-type: application/json' \
    -d '{"grant_type":"client_credentials","client_id":"<m2m-client-id>","client_secret":"<m2m-client-secret>","audience":"https://ahb-tabellen.hochfrequenz.app/mcp"}' \
    | jq -r .access_token)
  curl -H "Authorization: Bearer $TOKEN" https://ahb-tabellen.hochfrequenz.app/api/format-versions
  ```

  The token's `iss` (`https://auth.hochfrequenz.de/`) and `aud` match the backend configuration, which is all the guard checks. Use the stage audience and host for stage. Auth0 limits how many M2M tokens a tenant may issue, so cache the token until it expires instead of requesting one per call.

- **Entra (client-credentials grant):** only on a stack with `MCP_ENTRA_TENANT_ID` / `MCP_ENTRA_AUDIENCE` set (at the time of writing, neither deployed compose stack in hf-apps-collection sets them). The guard does not distinguish delegated from app-only tokens: it checks neither `scp` nor `roles`, so an app-only token from the same tenant is accepted if its `aud` is an `MCP_ENTRA_AUDIENCE` entry and its `iss` is the v2.0 issuer. Request it with `scope=api://<server-app-id>/.default` at `https://login.microsoftonline.com/<tenant>/oauth2/v2.0/token`; the resource app must issue v2 tokens (`requestedAccessTokenVersion: 2`, as in `infra/`), otherwise the token carries the v1 issuer `https://sts.windows.net/<tenant>/` and is rejected. Since no role is required, any app registration in the tenant that can get such a token is let in, unless _Assignment required_ is enabled on the server app's enterprise application. This path has not been tested against the live tenant.

### Connecting a client

The endpoint URL is `https://ahb-tabellen.hochfrequenz.app/mcp` (production) or `https://ahb-tabellen-stage.hochfrequenz.app/mcp` (stage). The old `.hochfrequenz.de` endpoint is shut down on 2027-01-13. When auth is enabled the client will open a browser for the Auth0 login on first connect.

Client registration: the Auth0 tenant uses OAuth **Client ID Metadata Documents** (CIMD). Claude (claude.ai / Desktop), Claude Code (v2.1.81 or newer), VS Code (GitHub Copilot) and opencode identify themselves with their published metadata URL and need no registration. Codex and ChatGPT derive their metadata URL from the server URL, so each `/mcp` URL has its own imported client; they are imported for the prod and stage `.app` endpoints. Cursor has no CIMD support and uses a pre-registered client id, see its entry below. Gemini CLI also uses a pre-registered client id plus a fixed local callback, see its entry below. Dynamic Client Registration is **disabled** on the tenant (it created one Auth0 application per install and ran into the tenant's application limit), so a client without CIMD support fails with "does not support dynamic client registration": update it, or ask us for a pre-registered client id (`claude mcp add … --client-id`). A CIMD client that is not set up on the tenant fails with `Unknown client`; ask us to register it. The tenant setup is documented in the private repo ahbicht-functions (`docs/auth0-mcp-client-registration.md`).

**Claude (Claude Code / Claude Desktop)** — add a remote MCP server:

```bash
claude mcp add --transport http ahb-tabellen https://ahb-tabellen.hochfrequenz.app/mcp
```

Or in the Claude Desktop / `claude.ai` connectors UI, add a custom connector with the same URL. (Equivalent `claude_desktop_config.json` / `.mcp.json` entry:)

```jsonc
{
  "mcpServers": {
    "ahb-tabellen": {
      "type": "http",
      "url": "https://ahb-tabellen.hochfrequenz.app/mcp",
    },
  },
}
```

**GitHub Copilot (VS Code)** — add to `.vscode/mcp.json` (or the user `mcp.json`):

```jsonc
{
  "servers": {
    "ahb-tabellen": {
      "type": "http",
      "url": "https://ahb-tabellen.hochfrequenz.app/mcp",
    },
  },
}
```

Then enable the server in the Copilot Chat **Agent mode** tool picker.

**Codex** — add the server and log in once (use the URL exactly as shown, without a trailing slash: Codex derives its client id from it):

```bash
codex mcp add ahb-tabellen --url https://ahb-tabellen.hochfrequenz.app/mcp
codex mcp login ahb-tabellen
```

**Cursor** — add this entry to `~/.cursor/mcp.json` and log in under MCP in the Cursor settings. This configuration was verified against AHB-Tabellen production.

```json
{
  "mcpServers": {
    "ahb-tabellen": {
      "url": "https://ahb-tabellen.hochfrequenz.app/mcp",
      "auth": { "CLIENT_ID": "tpc_4u7VWpmW1MvEzjj9TcddvJ" }
    }
  }
}
```

**Gemini CLI** — add this entry to `~/.gemini/settings.json` and log in with `/mcp auth ahb-tabellen` (the login has to be completed within 5 minutes; if Gemini CLI shows the server as "Disabled", the current folder may be untrusted: start Gemini CLI in a trusted folder, and use `/permissions` only for folders whose content and configuration you know). Verified with Gemini CLI 0.74.0 against AHB-Tabellen production on 2026-12-17: login, consent screen, tool list, a tool call, and renewal of an expired access token with a rotated refresh token. The language model was replaced by a local stand-in for the tool call, so a real Gemini model's tool choice is not tested.

```json
{
  "mcpServers": {
    "ahb-tabellen": {
      "httpUrl": "https://ahb-tabellen.hochfrequenz.app/mcp",
      "oauth": {
        "enabled": true,
        "clientId": "tpc_nghn67UJpqKMKyipVULuX3",
        "redirectUri": "http://localhost:7777/oauth/callback"
      }
    }
  }
}
```

**ChatGPT** — add a custom MCP connector with the same URL and OAuth authentication (depending on the plan/workspace, custom MCP connectors may have to be enabled first).

**opencode** — add to `opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "ahb-tabellen": {
      "type": "remote",
      "url": "https://ahb-tabellen.hochfrequenz.app/mcp",
      "enabled": true,
    },
  },
}
```

**Microsoft Copilot 365 agent (Entra ID)** — connect the MCP server as a tool in Copilot Studio so employees can use it with their Microsoft sign-in. Requires the `MCP_ENTRA_*` vars above (the Entra app registrations are provisioned as code with Pulumi — see `infra/`).

1. Two Entra **app registrations** must exist: a **server** app that _Exposes an API_ (`api://…/access_as_user`, manifest `requestedAccessTokenVersion: 2`) and a **client** app that holds that delegated permission plus a client secret.
2. In Copilot Studio: **Tools → Add a tool → Model Context Protocol**; Server URL `https://ahb-tabellen.hochfrequenz.app/mcp` (Streamable HTTP — SSE is unsupported). Choose auth **OAuth 2.0 → Manual** (Entra does not support open Dynamic Client Registration). Enter the v2.0 authorization endpoint `https://login.microsoftonline.com/<tenant>/oauth2/v2.0/authorize` and token endpoint `https://login.microsoftonline.com/<tenant>/oauth2/v2.0/token`, scope `api://<server-app-id>/access_as_user`, and the client app's ID + secret.
3. After the tool is created, copy Copilot's generated **callback URL** (`https://global.consent.azure-apim.net/redirect/…`) into the **client app → Authentication → Web → Redirect URIs**, then grant admin consent.
4. Ensure the agent uses **generative orchestration** and that the connector's **DLP** classification permits the target Power Platform environment.

The MCP server validates Entra tokens against `iss = https://login.microsoftonline.com/<tenant>/v2.0`, `aud = MCP_ENTRA_AUDIENCE`, and the token signature (JWKS at `https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`).

For local development against a server started with `npm run server:start`, use `http://localhost:3000/mcp`.

## 🚀 Deployment

The app runs as a container on the [hf-apps-collection](https://github.com/Hochfrequenz/hf-apps-collection)
platform: stacks `ahb-tabellen` ([ahb-tabellen.hochfrequenz.app](https://ahb-tabellen.hochfrequenz.app))
and `ahb-tabellen-stage` ([ahb-tabellen-stage.hochfrequenz.app](https://ahb-tabellen-stage.hochfrequenz.app)).

**Releases are cut by publishing a GitHub release**, not by pushing a bare tag: _Releases → Draft a
new release_, a new tag `v<major>.<minor>.<patch>` (e.g. `v2.2.0`, or `v2.2.0-rc01` for a pre-release).
The release's _pre-release_ checkbox decides the channel: ticked means stage only, unticked means
stage and production and moves `latest`. `.github/workflows/deploy.yml` then

1. runs the same checks as a pull request (a release cut from an unprotected branch cannot skip them),
2. fills in empty release notes from the commits (git-cliff, `cliff.toml`),
3. builds and pushes `ghcr.io/hochfrequenz/ahb-tabellen:<tag>`, and
4. **deploys it by itself**: hf-apps-collection's _Deploy image_ pins the new tag and digest in a PR
   that merges itself, and Dockhand rolls it out within five minutes. How to hold a release back
   and how to roll back: [Releasing an app](https://github.com/Hochfrequenz/hf-apps-collection/blob/main/docs/RELEASING.md).

> [!NOTE]
> Until 2026-12 a pushed tag built the image and created the release itself, and an `-rc` in the
> tag meant stage. Pushing a bare tag now does nothing.

The former Azure App Service deployment is retired: the App Service and its resources are
deleted, and so are the deploy jobs. `infra/` now holds only the Microsoft Entra ID app
registrations for Microsoft sign-in, see [`infra/README.md`](infra/README.md). The
`ahb-tabellen/stage - preview deployment` check on pull requests comes from Pulumi Cloud's GitHub
app, not from this repository; it fails while that app has no `azuread` credentials.

## Update the database

### Overview

The `ahb.db` file is a SQLite database that contains AHB (Anwendungshandbuch) data for the energy industry.
This database serves as the primary data source for the AHB Tabellen application.

The database is created using the [fundamend](https://github.com/Hochfrequenz/xml-fundamend-python/) Python package, which processes XML files containing AHB specifications.

The [database generation script](https://github.com/Hochfrequenz/xml-migs-and-ahbs/blob/main/load_ahbs_into_sqlitedb.py) is located in a private repository that contains all the raw XML files from `bdew-mako.de`:
The source XML files must be paid for, so they are not publicly available, which is why the repository is private.

### Maintenance

To update the database with new AHB data:

The database used to be committed to this repository as an 84 MB encrypted archive, which grew
`.git` by that much on every update and shipped inside the application image. It is now published
as its own versioned image and seeded into a volume on the host, so the application image contains
no data at all.

**Nothing in this repository is involved.** The database is built, versioned and published by
[xml-migs-and-ahbs](https://github.com/Hochfrequenz/xml-migs-and-ahbs), which is where the source
XML lives; this application only names a version to consume.

1. Access the private [xml-migs-and-ahbs repository](https://github.com/Hochfrequenz/xml-migs-and-ahbs/)
2. If necessary, update the XML files by **manually** downloading them from the bdew-mako.de website because their API exists but is PITA. Commit the files to a feature branch and fix all the errors found by the CI before squashing to main.
3. [Create a new release](https://github.com/Hochfrequenz/xml-migs-and-ahbs/releases/new) in the xml-migs-and-ahbs repository
4. Wait. That release builds the database and then publishes it automatically as
   `ghcr.io/hochfrequenz/xml-migs-and-ahbs:<release tag>`. No manual step here.
5. That workflow also deploys it to **stage** by itself: hf-apps-collection's _Deploy image_ opens a
   PR that changes the seed job's `image:` and `AHB_DB_VERSION` on the application service
   together, and merges itself. **Both, always** — the image re-seeds the volume, and
   `AHB_DB_VERSION` changes the application service's definition, which is what makes compose
   recreate its container. Without it the running process keeps its open file descriptor on the
   replaced database, and the deploy reports success while the app serves the previous dataset.
   The stacks mark `AHB_DB_VERSION` with `# follows-tag:`, so the deploy moves it with the image.
6. Verify on stage, then promote to production by hand: hf-apps-collection → Actions → _Deploy
   image_ with the tag and digest stage runs, _prerelease_ unticked. A database release never
   reaches production by itself.

Nothing is committed to this repository and no release of this application is required: the
database and the code version independently.

### Reach measurement (Umami)

The app can count page views with the self-hosted Umami of the platform
(`https://analytics.hochfrequenz.app/script.js`, stack `umami` in hf-apps-collection, HAPPS-10).
It is **off unless `APP_UMAMI_WEBSITE_ID` is set to a UUID**: the id reaches the bundle only
through `/config.js`, nothing is compiled in. Unset, empty or not a UUID: the tracker is not loaded
at all and the opt-out page does not exist (the server leaves an id of another shape out of
`/config.js` and logs a warning once). Production gets the id only after the data protection
officer has signed off; set it in the stack's `.env` in hf-apps-collection.

- `src/app/core/analytics/umami.ts` loads the tracker at startup with `data-do-not-track`,
  `data-exclude-hash` and a `data-before-send` hook. The hook removes screen resolution and
  language from every event and cleans `url` and `referrer`:
  - Only allowlisted query parameters are kept, and only if their value passes the parameter's
    rule: `query` (free text, no value rule), `fv-old`, `fv-new` and `format-version` (`FV` plus
    four digits), `version` (MIG version such as `S2.1` or `2.4c`) and `pruefi` (five digits,
    Bedingung page). Every other parameter is dropped.
  - Every kept value is dropped if it is longer than 100 characters, contains an `@` (also the
    fullwidth `＠`, after NFKC normalization), still contains a percent-encoding after decoding, or,
    once NFKC-normalized and stripped of everything but ASCII letters and digits, contains a
    MaLo/MeLo/NeLo/TR/SR id or any run of ten or more digits.
  - A referrer from another site is reduced to its origin (`https://example.com`); a referrer from
    this app is cleaned like `url`.
  - A pageview whose cleaned `url` equals the previous pageview's is not sent, so dropping a
    parameter (e.g. the MIG view's `node`) does not inflate the count. Named events are never
    dropped.
- `/reichweitenmessung` (linked in the footer, no login needed) explains the measurement and lets
  visitors opt out in their browser (`localStorage['umami.disabled']`). Like the tracker, the page
  and its footer link exist only while `APP_UMAMI_WEBSITE_ID` is a UUID; otherwise the footer link
  is hidden and the route redirects to the start page.
- There is no Content-Security-Policy to extend: neither the Express server nor the platform's
  Traefik sets one for this app. If one is added, allow `https://analytics.hochfrequenz.app` in
  `script-src` and `connect-src`.

### Security

The archive password (`SQLITE_AHB_DB_7Z_ARCHIVE_PASSWORD`, in the Hochfrequenz 1Password vault
and the GitHub organization-wide secrets) is not used anywhere in this repository any more. The
image is built upstream from the _unencrypted_ release artifact, so no password reaches a
container that runs this image, and none is needed to deploy it.

The `xml-migs-and-ahbs` package on GHCR holds the database unencrypted and **must be private**, for the same
reason this application's image is: the underlying XML is paid for. The publishing workflow
asserts it on every run.

## 🔗 Links

- Generate machine-readable files from AHB documents with [KohlrAHBi](https://github.com/Hochfrequenz/kohlrahbi) 🥬.
- Official edi@energy AHB documents are provided by BDEW at [edi-energy.de](https://www.edi-energy.de/index.php?id=38).
- To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.

## 📝 Changelog

The changelog is generated using [git-cliff](https://github.com/orhun/git-cliff) and is automatically added to the GitHub release.

To generate the changelog locally, run

```bash
$ git cliff -o CHANGELOG.md --github-token <your-github-token>
```

The github token is required to avoid rate limiting.
