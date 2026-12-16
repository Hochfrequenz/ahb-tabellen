# Runbook: move the HF apps from `*.hochfrequenz.de` to `*.hochfrequenz.app`

Written 2026-11-30 as a spike for one host. Rewritten 2026-12-08 to cover every HF app, the current
state, and the steps still to come. It is part of
[the domain migration plan](./2026-11-23-de-to-app-domain-migration.md).

**Status on 2026-12-16:**

- **Prod:** all four `*.hochfrequenz.de` hosts point at Cloudflare and redirect to `.app`.
- **ahb-tabellen MCP:** `.de` MCP is proxied by a Worker to the `.app` server until
  **2027-01-13**.
- **Stage:** the four `*.stage.hochfrequenz.de` hosts redirect to their `-stage.hochfrequenz.app`
  hosts.
- **Azure:** every Azure resource of the HF apps was deleted on 2026-12-16. There is no Azure
  rollback any more.

The `.app` hosts are the real deployments: Compose stacks in
[hf-apps-collection](https://github.com/Hochfrequenz/hf-apps-collection), deployed through Dockhand.
`mako-prozesse.hochfrequenz.de` is **out of scope**: it resolves to Squarespace.

## Contents

1. [How it works](#how-it-works)
2. [Current state per host](#current-state-per-host)
3. [Timeline](#timeline)
4. [Procedure: move one host](#procedure-move-one-host)
5. [ahb-tabellen: MCP and the Worker](#ahb-tabellen-mcp-and-the-worker)
6. [Stage hosts](#stage-hosts)
7. [Shutdown on 2027-01-13](#shutdown-on-2027-01-13)
8. [Rollback](#rollback)
9. [What stays forever](#what-stays-forever)
10. [Open points](#open-points)
11. [History and decisions](#history-and-decisions)

## How it works

The `hochfrequenz.de` zone stays at INWX. Moving it to Cloudflare was ruled out on 2026-11-30.
Instead, each `.de` hostname becomes a **Cloudflare for SaaS custom hostname** on the
`hochfrequenz.app` zone. Cloudflare then answers for it and redirects it.

```
Browser / client
      │  <app>.hochfrequenz.de
      ▼
INWX:   CNAME <app> → de-redirect.hochfrequenz.app        (TTL 300)
        TXT   _acme-challenge.<app>, _cf-custom-hostname.<app>   (certificate + ownership)
      ▼
Cloudflare, zone hochfrequenz.app (custom hostname, certificate issued by Cloudflare)
      │
      ├─ bedingungsbaum, ebd, fristenkalender:
      │     Bulk Redirect list de_to_app → 301 https://<app>.hochfrequenz.app/<path>?<query>
      │
      └─ ahb-tabellen (until 2027-01-13):
            Worker ahb-tabellen-de-redirect
              ├─ /mcp, /.well-known/oauth-protected-resource* → proxy to .app (resource rewritten to .de)
              └─ everything else → 301 to .app
```

### Shared Cloudflare objects

All of these live in the account **"Joscha.metze@hochfrequenz.de's Account"**
(`1a03adc9aadcc2c4a5b4202ccbe26f7b`). Every plan is Free: the zone plan, Workers and Custom
Hostnames (up to 100 hostnames included, no payment prompt).

| Object                                     | Value                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Fallback origin record                     | `AAAA de-fallback.hochfrequenz.app → 100::`, proxied, set as fallback origin (Active)                                                        |
| CNAME target                               | `CNAME de-redirect.hochfrequenz.app → de-fallback.hochfrequenz.app`, proxied. All INWX CNAMEs point here, so a new origin needs no INWX edit |
| Bulk Redirect list                         | `de_to_app` (account level)                                                                                                                  |
| Bulk Redirect rule                         | `de-to-app legacy hostnames` → list `de_to_app`, enabled                                                                                     |
| Worker (temporary)                         | `ahb-tabellen-de-redirect`, route `ahb-tabellen.hochfrequenz.de/*` on zone `hochfrequenz.app`, fail closed                                   |
| Edge IPs (for `--resolve` tests, may move) | `104.21.93.90`, `172.67.208.123`                                                                                                             |

Three facts were measured, not taken from the docs:

- **Validation before cutover.** Custom hostnames validate and get a certificate while the CNAME
  still points at Azure. The "another CDN" warning did not apply.
- **Bulk Redirects apply.** They **do** fire on custom-hostname traffic.
- **Order.** Bulk Redirects run **before** Workers. A host-wide list entry would catch every path,
  `/mcp` included. That is why ahb-tabellen uses a Worker for now.

## Current state per host

### Prod

All prod hosts were checked on 2026-12-08: CNAME at `ns.inwx.de`, certificate on the `.de` name.
"Old target" is the Azure resource the host pointed at before; all of them were deleted on
2026-12-16.

| Host                              | INWX CNAME (TTL 300)           | Served by                | Old target (deleted)                            | Certificate                                                 |
| --------------------------------- | ------------------------------ | ------------------------ | ----------------------------------------------- | ----------------------------------------------------------- |
| `bedingungsbaum.hochfrequenz.de`  | `de-redirect.hochfrequenz.app` | `de_to_app`, 301         | `white-cliff-0741d7b03.5.azurestaticapps.net`   | SSL.com (Cloudflare TLS Issuing ECC CA 4), until 2027-03-07 |
| `ebd.hochfrequenz.de`             | `de-redirect.hochfrequenz.app` | `de_to_app`, 301         | `purple-pebble-028724203.5.azurestaticapps.net` | SSL.com, until 2027-03-07                                   |
| `fristenkalender.hochfrequenz.de` | `de-redirect.hochfrequenz.app` | `de_to_app`, 301         | `icy-stone-001be1b03.4.azurestaticapps.net`     | Google Trust Services (WE1), until 2027-03-07               |
| `ahb-tabellen.hochfrequenz.de`    | `de-redirect.hochfrequenz.app` | Worker (301 + MCP proxy) | `ahb-tabellen20188ac4.azurewebsites.net`        | SSL.com, until 2027-03-07                                   |

Cloudflare renews the certificates on its own as long as the TXT records stay in place.

`de_to_app` entries (each: 301, preserve query string ✔, subpath matching ✔, preserve path suffix
✔, include subdomains ✘):

| Source                             | Target                                      |
| ---------------------------------- | ------------------------------------------- |
| `bedingungsbaum.hochfrequenz.de/`  | `https://bedingungsbaum.hochfrequenz.app/`  |
| `ebd.hochfrequenz.de/`             | `https://ebd.hochfrequenz.app/`             |
| `fristenkalender.hochfrequenz.de/` | `https://fristenkalender.hochfrequenz.app/` |

ahb-tabellen is deliberately **not** in the list yet, see
[ahb-tabellen](#ahb-tabellen-mcp-and-the-worker).

TXT records at INWX (TTL 3600, names relative to the zone):

| Name                                  | Value(s)                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `_acme-challenge.bedingungsbaum`      | `EeeexrKAIHJyqRqZ2p_gUIqNaFwu3K6yKsfqKUVcivg`, `JeoX3_xUuwKeWy2MeZPz-kHucwUbezJkQbpYoh792iE` |
| `_cf-custom-hostname.bedingungsbaum`  | `5a0f4aa4-3e5b-45bc-be3a-a3380342779c`                                                       |
| `_acme-challenge.ebd`                 | `HiODcSS_VfILMKAIEpPOzH7n69XRpRgZm8Hal6mEkKs`, `hWfjNdVzZgqxWWA42Yq48iVnEXnqSrm3Vv7ieBCAGNc` |
| `_cf-custom-hostname.ebd`             | `ce9420f8-7c78-4d6d-97fb-c9247c1854f0`                                                       |
| `_acme-challenge.fristenkalender`     | `jvribgKaJX9rVZfJb3K-QM3OTjxSJ5ZIjjrSTvMguUU`                                                |
| `_cf-custom-hostname.fristenkalender` | `d14ce2dc-077c-44d3-83a0-a0058b062222`                                                       |
| `_acme-challenge.ahb-tabellen`        | `DEQgGTA_gZ1qJp35RGvbg3WrRZDPVlf6K-crQJWZlNs`, `bi94fjcXxzetb_iPvDZtE9YE9XMJ4QYPl-Wdrr89Tqg` |
| `_cf-custom-hostname.ahb-tabellen`    | `64bd5c60-2004-4b54-8741-032d9cf48cfe`                                                       |

### Stage

Checked on 2026-12-16: every old stage host has its INWX CNAME on `de-redirect.hochfrequenz.app` and
answers 301 to its new host, path and query preserved. The new host name is not a TLD swap:
`.stage.` becomes `-stage.`.

| Old host                                | Old Azure target (deleted)                    | New host                                 |
| --------------------------------------- | --------------------------------------------- | ---------------------------------------- |
| `bedingungsbaum.stage.hochfrequenz.de`  | `purple-pond-040c90903.azurestaticapps.net`   | `bedingungsbaum-stage.hochfrequenz.app`  |
| `ebd.stage.hochfrequenz.de`             | `white-water-047c71203.5.azurestaticapps.net` | `ebd-stage.hochfrequenz.app`             |
| `fristenkalender.stage.hochfrequenz.de` | `brave-ocean-076b69903.4.azurestaticapps.net` | `fristenkalender-stage.hochfrequenz.app` |
| `ahb-tabellen.stage.hochfrequenz.de`    | `ahb-tabellen1c6d8f3e.azurewebsites.net`      | `ahb-tabellen-stage.hochfrequenz.app`    |

`POST https://ahb-tabellen.stage.hochfrequenz.de/mcp` also gets a 301, so stage MCP clients on the
old URL fail. That is intended: nothing has to keep working on `.stage.de`.

### Monitoring

The Oh Dear status page [hf-apps-prod](https://ohdear.app/status-page/hf-apps-prod) lists only the
four `.app` hosts. The ahb-tabellen `.de` site, including its application health check on
`/api/health`, was deleted on 2026-12-08. Afterwards the per-minute requests to the Worker stopped.

## Timeline

| Date       | What                                                                                                                                                                                                                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-30 | Zone move to Cloudflare ruled out; Option A (Cloudflare for SaaS) chosen.                                                                                                                                                                                                                                                                     |
| 2026-12-07 | bedingungsbaum, ebd and fristenkalender cut over and verified. ahb-tabellen v2.1.0 (#1110, dual audience) released and deployed to both stacks. ahb-tabellen website cut over with the Worker.                                                                                                                                                |
| 2026-12-08 | Auth0 API for `ahb-tabellen.hochfrequenz.app/mcp` created. Prod `.env` set to both audiences plus `MCP_RESOURCE`, deployed and verified. Oh Dear `.de` site deleted. Internal announcement sent, with the shutdown date.                                                                                                                      |
| 2026-12-10 | Stage MCP fixed: Auth0 API for `ahb-tabellen-stage.hochfrequenz.app/mcp` created, stage `.env` set to it, deployed and verified (hf-apps-collection#24).                                                                                                                                                                                      |
| 2026-12-11 | MCP logins failed with `Unknown client` since 2026-12-10 (#1117): the Auth0 cleanup (ahbicht-functions#814) had deleted the CIMD clients. Re-imported Claude, Claude Code, VS Code and opencode, and newly imported Codex and ChatGPT per MCP server (ahbicht-functions#874). Pulumi Cloud PR previews for `ahb-tabellen/stage` switched off. |
| 2026-12-16 | All Azure resources of the HF apps deleted through Pulumi. The Worker still proxied `.de` MCP to the prod App Service, so `.de` MCP returned Cloudflare 530 until the Worker was switched to proxy to `.app` (version `59c67f21`), the same day. `infra/` reduced to the stage Entra app registrations (#1157).                               |
| 2027-01-11 | Scheduled reminder (Kevin's Claude app): drafts a final reminder to the company and to-dos for Kevin.                                                                                                                                                                                                                                         |
| 2027-01-13 | **Shutdown:** `.de` MCP endpoint and old stage hosts go away. Scheduled reminder with the checklist below.                                                                                                                                                                                                                                    |

## Procedure: move one host

This is the procedure that worked for all four prod hosts. Use it for the stage hosts. Replace
`<app>` and `<host>`.

**Access needed:**

- Cloudflare: the account above, either the dashboard or an API token with **SSL and Certificates:
  Write** on the `hochfrequenz.app` zone.
- INWX: edit rights on `hochfrequenz.de`. Use
  `https://account.inwx.de/de/nameserver2#tab=ns`.

### 1. Record the current target

```bash
dig +short @ns.inwx.de <host> CNAME
```

Write it down. It is the rollback value.

### 2. Create the custom hostname

Dashboard → zone `hochfrequenz.app` → SSL/TLS → Custom Hostnames → Add:

- hostname `<host>`
- minimum TLS 1.2
- validation **TXT**, not HTTP: HTTP validation only works after the CNAME has moved
- default origin

Equivalent API call:

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/custom_hostnames" \
  -H "Authorization: Bearer $CF_API_TOKEN" -H 'Content-Type: application/json' \
  --data '{"hostname":"<host>","ssl":{"method":"txt","type":"dv"}}'
```

Cloudflare then lists the TXT records it needs:

- **two** `_acme-challenge` values when the CA is SSL.com, **one** for Google Trust Services
  (Cloudflare picks the CA);
- one `_cf-custom-hostname` value for ownership.

The POST reply often leaves them out. Read them back a few seconds later. If more than a day
passes, re-read them, because DCV tokens can rotate.

### 3. Add the TXT records at INWX

Names are relative to the zone, e.g. `_acme-challenge.ebd`. Use TTL 3600. Don't touch the CNAME
yet.

INWX UI notes:

- **Add:** set the type to **TXT** before filling in the fields.
- **Open:** double-click a record to open it.
- **Edit vs delete:** the pencil (edit) sits directly left of the × (delete). The × opens a delete
  confirmation, so aim carefully.

Check that every record resolves at `ns.inwx.de` and `1.1.1.1`. Within minutes to about 15 minutes,
the custom hostname and its certificate should both be **Active**, while the CNAME still points at
Azure.

### 4. Add the redirect and test it before any DNS change

Add an entry to `de_to_app`:

- source `<host>/`
- target `https://<new-host>/`
- 301
- preserve query string ✔ (the default is **off**, which would drop every bookmark's query)
- subpath matching ✔, preserve path suffix ✔

No new rule is needed. Then test against the edge:

```bash
curl -sS -o /dev/null -D - --resolve '<host>:443:104.21.93.90' \
  'https://<host>/some/deep/path?a=1&b=two' | grep -iE '^(HTTP/|location:)'
# want: 301 and Location with the same path and query on the new host
```

`--resolve` sets the connection IP, SNI and `Host` together. That way it exercises the real edge
path while public DNS still points at Azure.

### 5. Cut over

Set the CNAME `<app>` at INWX to `de-redirect.hochfrequenz.app` with **TTL 300**, in one edit.

Lowering the TTL an hour ahead only makes the switch faster. Resolvers that still cache the old
answer keep reaching the working Azure site. How fast a rollback takes effect depends on the new
TTL (300).

During the migration the Azure resource and its custom-domain binding stayed in place as the
rollback. They are deleted now, so a new host has no rollback target.

### 6. Verify

```bash
curl -sS -o /dev/null -D - 'https://<host>/some/path?x=1' | grep -iE '^(HTTP/|location:)'
curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' -L 'https://<host>/'
echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
```

Then:

- Log in once in a real browser through a `.de` deep link.
- Point any Oh Dear check from `.de` to `.app`, or delete it.

## ahb-tabellen: MCP and the Worker

ahb-tabellen is different from the static apps in three ways:

- **One deployment.** Until 2026-12-16, `.de` MCP was served by a frozen Azure App Service
  (v1.9.2). Now both hostnames reach the Compose stack `stacks/ahb-tabellen`.
- **MCP endpoint with Auth0.** `/mcp` has an OAuth audience that is tied to the hostname.
- **Redirects break MCP.** fetch drops the `Authorization` header on a cross-origin redirect. A
  client configured for `.de` would also reject `.app` metadata, because MCP clients refuse
  resource metadata from a different origin. A redirect therefore can't move MCP clients. They
  have to be reconfigured.

That's why `.de` MCP keeps its own URL until 2027-01-13, while the website already redirects. The
Worker proxies it to `.app`, and `.app` accepts tokens for the `.de` audience
([Auth0 and the server config](#auth0-and-the-server-config)).

### The Worker

`ahb-tabellen-de-redirect`, deployed version `59c67f21` (2026-12-16). It replaced `58a0693e`, which
proxied to the Azure App Service `ahb-tabellen20188ac4` that no longer exists.

```js
// ahb-tabellen.hochfrequenz.de: 301 the website to .app, proxy MCP to the .app server.
// The Azure App Service this used to proxy to was deleted on 2026-12-16. The .app server accepts
// tokens for the .de audience (MCP_AUTH0_AUDIENCE lists both, ahb-tabellen#1110), so .de MCP
// clients keep working. They must still see their own resource URL, so the protected-resource
// metadata and the 401 challenge are rewritten from .app to .de.
// /mcp-integration is an SPA page, so match exactly.
const DE = 'https://ahb-tabellen.hochfrequenz.de';
const APP = 'https://ahb-tabellen.hochfrequenz.app';
const isMcpPath = p =>
  p === '/mcp' ||
  p.startsWith('/mcp/') ||
  p === '/.well-known/oauth-protected-resource' ||
  p.startsWith('/.well-known/oauth-protected-resource/');

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!isMcpPath(url.pathname)) {
      return Response.redirect(APP + url.pathname + url.search, 301);
    }
    const upstream = await fetch(new Request(new URL(url.pathname + url.search, APP), request), {
      redirect: 'manual',
    });
    const headers = new Headers(upstream.headers);
    const challenge = headers.get('www-authenticate');
    if (challenge) headers.set('www-authenticate', challenge.split(APP).join(DE));

    if (url.pathname.startsWith('/.well-known/oauth-protected-resource') && upstream.ok) {
      const meta = await upstream.json();
      if (typeof meta.resource === 'string') meta.resource = meta.resource.split(APP).join(DE);
      headers.delete('content-length');
      return new Response(JSON.stringify(meta), { status: upstream.status, headers });
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
```

Without the rewrite, `.de` clients would get `.app` metadata and refuse it (see above). Deploy a
change as a new version (`wrangler versions upload`, then `wrangler versions deploy <id>@100%`), so
the route and the other settings stay untouched. Workers Free covers the traffic: about 1.7k
requests on the first day.

Verify after every change:

```bash
curl -s https://ahb-tabellen.hochfrequenz.de/.well-known/oauth-protected-resource/mcp
# want: "resource":"https://ahb-tabellen.hochfrequenz.de/mcp"
curl -s -o /dev/null -D - -X POST https://ahb-tabellen.hochfrequenz.de/mcp \
  -H 'content-type: application/json' -d '{}' | grep -iE '^HTTP|www-authenticate'
# want: 401, resource_metadata on .de
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' 'https://ahb-tabellen.hochfrequenz.de/ahb/FV2504?x=1'
# want: 301 to the same path and query on .app
```

Verified 2026-12-16 with these three checks. A full login with a real MCP client against `.de`
was not tested.

### Auth0 and the server config

| Auth0 API                                  | Identifier                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AHB-Tabellen MCP (Prod)                    | `https://ahb-tabellen.hochfrequenz.de/mcp`        | Used by `.de` clients (via the Worker) and accepted by `.app`                                                                                                                                                                                                                                                                                                                                                             |
| AHB-Tabellen MCP (prod, hochfrequenz.app)  | `https://ahb-tabellen.hochfrequenz.app/mcp`       | Created 2026-12-08 as a copy of the `.de` settings: RS256, access-token TTL 86400/7200, offline access on, skip consent on, RBAC off, user and client policy `require_client_grant`, third-party default grants (user and client) authorized, so Claude and other dynamically registered clients get tokens. "EddiAI - EGT" has a user-delegated grant, as on `.de`. Auth0 auto-created a "(Test Application)" M2M client |
| AHB-Tabellen MCP (stage, hochfrequenz.app) | `https://ahb-tabellen-stage.hochfrequenz.app/mcp` | Created 2026-12-10 (id `6b18507612ec69ac606dec4c`) with the same settings as the old stage API: offline access on, skip consent on, RBAC off, `require_client_grant`, third-party default grants (user and client) authorized. No test application was auto-created                                                                                                                                                       |
| AHB Tabellen MCP (Stage)                   | `https://ahb-tabellen.stage.hochfrequenz.de/mcp`  | Old stage                                                                                                                                                                                                                                                                                                                                                                                                                 |

An API identifier can't be changed after creation.

The issuer the server trusts is the custom domain `https://auth.hochfrequenz.de/`. Tokens from the
dashboard's Test tab carry `iss https://hochfrequenz.eu.auth0.com/`, so they **don't** work against
the server. Test with a real MCP client instead.

Prod `.env` in `stacks/ahb-tabellen` (set and deployed 2026-12-08):

```
MCP_AUTH0_AUDIENCE=https://ahb-tabellen.hochfrequenz.de/mcp,https://ahb-tabellen.hochfrequenz.app/mcp
MCP_RESOURCE=https://ahb-tabellen.hochfrequenz.app/mcp
```

Stage `.env` in `stacks/ahb-tabellen-stage` (set and deployed 2026-12-10). Stage only serves
`.app`, so it needs one audience. `MCP_RESOURCE` is set explicitly anyway. Before 2026-12-10, stage
advertised the prod `.de` resource, because its `.env` had been copied from prod:

```
MCP_AUTH0_AUDIENCE=https://ahb-tabellen-stage.hochfrequenz.app/mcp
MCP_RESOURCE=https://ahb-tabellen-stage.hochfrequenz.app/mcp
```

Verified 2026-12-10: the stage metadata returns the `-stage.app` resource, and a POST to `/mcp`
without a token returns 401 with `resource_metadata` on `-stage.app`.

`MCP_RESOURCE` is required as soon as there is more than one audience. A `.env` change takes effect
only after a Dockhand deploy; merging hf-apps-collection doesn't deploy (its ADR-0002).

Verify after every deploy:

```bash
curl -s https://ahb-tabellen.hochfrequenz.app/.well-known/oauth-protected-resource/mcp
# want: "resource":"https://ahb-tabellen.hochfrequenz.app/mcp"
curl -s -o /dev/null -D - -X POST https://ahb-tabellen.hochfrequenz.app/mcp \
  -H 'content-type: application/json' -d '{}' | grep -i www-authenticate
# want: 401, resource_metadata on .app
```

Verified 2026-12-08 for `.app`, and with a real Claude connector on `.app` (its calls did not show
up in the Worker log). `.de` advertises the `.de` resource, rewritten by the Worker, as intended.

### Who still uses `.de` MCP

Dashboard → Workers → `ahb-tabellen-de-redirect` → Observability. Filter on `hochfrequenz.de/mcp`,
over the last 7 days. Open events to see `user-agent`, `cf-connecting-ip` and `asOrganization`.

- **Volume:** 566 requests in the 24 hours up to 2026-12-08 14:30.
- **User agents:** `claude-code/…` (Claude Code / desktop) and `Claude-User`, which is a claude.ai
  connector calling from Anthropic's servers.
- **Log delay:** the log trails by up to about a minute. Wait before concluding that a request did
  not happen.

### Internal announcement (sent 2026-12-08)

- **Prod links:** the old prod URLs keep redirecting.
- **Stage:** use only the `*-stage.hochfrequenz.app` URLs. The old stages go away on 2027-01-13.
- **MCP:** reconnect AHB-Tabellen MCP connectors to `https://ahb-tabellen.hochfrequenz.app/mcp`.
  The `.de` endpoint works only until 2027-01-13.

## Stage hosts

The options as they were weighed. The redirect was chosen.

- **Redirect (recommended):** repeat the [procedure](#procedure-move-one-host) for each of the four
  hosts, with target `https://<app>-stage.hochfrequenz.app/`. That's four more custom hostnames
  (8 of 100 used afterwards) and four `de_to_app` entries. ahb-tabellen stage needs no Worker:
  after the shutdown, nothing has to keep working on `.stage.de`. Its `/mcp` gets a 308 entry like
  prod.
- **Just delete:** remove the four CNAMEs at INWX and the Azure resources. Old stage links then
  fail with a DNS error instead of redirecting.

Done: the stage hosts redirect (see [Stage](#stage)), and their Azure resources were deleted on
2026-12-16.

## Shutdown on 2027-01-13

### Checks first

1. **`.de` MCP traffic.** In the Worker log, filter on `hochfrequenz.de/mcp` over the last 7 days.
   Group by user agent and IP, and talk to whoever is left. The goal is zero.
2. **Auth0 clients.** "EddiAI - EGT" and other clients must be configured against the `.app` API.

The Azure checks that used to be here are gone with Azure (deleted 2026-12-16).

### Then, in this order

1. **Redirect entries for ahb-tabellen.** Add two `de_to_app` entries:
   - `ahb-tabellen.hochfrequenz.de/` → `https://ahb-tabellen.hochfrequenz.app/`, 301, same flags
     as the others;
   - `ahb-tabellen.hochfrequenz.de/mcp` → `https://ahb-tabellen.hochfrequenz.app/mcp`, **308**, so
     method and body survive.

   That the more specific `/mcp` entry wins over the host-wide one is expected but **unverified**.
   Test it with `--resolve` and `-X POST` before step 2. Because Bulk Redirects run before the
   Worker, these entries take over the moment they're added.

2. **Delete the Worker** `ahb-tabellen-de-redirect` and its route.
3. **Prod `.env`:** set `MCP_AUTH0_AUDIENCE=https://ahb-tabellen.hochfrequenz.app/mcp` and deploy
   via Dockhand. `MCP_RESOURCE` can stay. Update `stacks/ahb-tabellen/.env.example`; stage already has only the `.app` audience.
4. **Auth0:** delete the API `https://ahb-tabellen.hochfrequenz.de/mcp`.
5. **Pulumi:** remove the empty stacks `ahb-tabellen/prod` and `ahb-tabellen/dev`. The stack
   `ahb-tabellen/stage` stays: since #1157 it holds only the stage Entra app registrations.

### Azure and Pulumi state

All Azure hosting of the HF apps was deleted on 2026-12-16, through Pulumi:

- **ahb-tabellen:** `pulumi destroy` on the stacks `prod` and `dev`, and a targeted destroy of the
  Azure resources in `stage`, which kept the Entra app registrations.
- **The rest** (AHBicht, Fristenkalender, EBD, the old `ebd_parser`): the resource groups were
  imported into the Pulumi project `Hochfrequenz/azure-hf-apps-retirement` and destroyed there.

The disabled `deploy-stage` / `deploy-production` jobs and the hosting code in `infra/` were removed
in #1157.

## Rollback

There is no rollback to Azure: the Static Web Apps and App Services the `.de` hosts used to point
at were deleted on 2026-12-16. Setting an INWX CNAME back would only break the host.

The only rollback left is in the Worker: Dashboard → Workers → `ahb-tabellen-de-redirect` →
Deployments, or `wrangler versions deploy <id>@100%`. Don't go back to `58a0693e`: it proxies MCP
to the deleted App Service and returns 530.

## What stays forever

These keep old links and bookmarks working and let the certificates renew:

- the INWX CNAMEs to `de-redirect.hochfrequenz.app` and their TXT records;
- the Cloudflare custom hostnames, the fallback origin and `de-redirect` records;
- the `de_to_app` entries and their rule.

Deleting any of them breaks the redirect for that host.

## Open points

- **Entra / Copilot 365 agent: out of scope.** Entra MCP auth isn't live anywhere, and the compose
  files don't pass `MCP_ENTRA_*`. Moving it to `.app` is its own change: compose wiring, two env
  vars, and the Copilot Studio Server URL.
- **Stray comma in an Auth0 identifier.** The Auth0 API "AHBicht MCP (stage, hochfrequenz.app)" has
  identifier `https://ahbicht-stage.hochfrequenz.app/mcp,` with a trailing comma. Identifiers can't
  be edited, so it needs a new API if it matters.
- **Unexplained records for `app.hochfrequenz.de`.** The zone already held `_acme-challenge.app`
  and `_cf-custom-hostname.app` before this work, so `app.hochfrequenz.de` was a Cloudflare custom
  hostname somewhere. It's not known where.
- **Bulk Redirect specificity:** unverified, see shutdown step 1.

## History and decisions

Kept short. The full reasoning is in the migration plan.

- **Gate (2026-12-07):** does a deep link survive login on `.app`?
  - ahb-tabellen: yes.
  - ebd and fristenkalender: no. That was an app bug: the auth guard dropped path and query.
    Fixed by entscheidungsbaumdiagramme#786 and fristenkalender-frontend#574, both merged
    2026-12-07.
  - bedingungsbaum: already round-tripped `appState.targetUrl`.
- **Order:** bedingungsbaum went first because `.de` and `.app` returned byte-identical responses
  for any path (a catch-all SPA), so a path-preserving redirect couldn't produce a 404. ebd and
  fristenkalender followed the same day, without the planned soak, after Kevin confirmed
  bedingungsbaum in a browser.
- **Decision point A:** Cloudflare accepted a `.de` hostname as a custom hostname on the `.app`
  zone.
- **Decision point B:** validation worked while Azure still served the hostname.
- **Redirect engine:** Bulk Redirects (3a) worked. The Worker-only and Traefik-via-tunnel
  alternatives (3b/3c) weren't needed for the static apps. ahb-tabellen uses a Worker
  temporarily, but only to keep `.de` MCP working (first on Azure, since 2026-12-16 proxied to
  `.app`), not for the redirect itself.
- **ahb-tabellen MCP:** made dual-audience in Hochfrequenz/ahb-tabellen#1110 (v2.1.0) so `.app`
  accepts tokens for both hostnames during the transition. Earlier versions treated `a,b` as a
  single audience and rejected every token. Never give the Azure `.de` deployments an audience
  list. (Moot since 2026-12-16: those deployments are deleted.)
- **What a redirect doesn't fix:** the MCP audience, one forced re-login per user, and per-origin
  `localStorage`. These are independent of the redirect; see the migration plan.
