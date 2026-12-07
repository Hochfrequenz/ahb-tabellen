# Runbook: redirect `bedingungsbaum.hochfrequenz.de` to `.app`

Status: ready to execute · written 2026-11-30 · step 1 of
[the domain migration plan](./2026-11-23-de-to-app-domain-migration.md)

This is **a spike, not a template**. Three things about Cloudflare for SaaS are genuinely
unverified, and doing the cheapest host first exists to settle them. Expect to stop at a decision
point and pick a branch — that is the procedure working, not failing.

## What this proves

| Question                                                                                             | Settled by |
| ---------------------------------------------------------------------------------------------------- | ---------- |
| Will Cloudflare accept a `.de` hostname as a custom hostname on the `.app` zone?                     | Phase 1    |
| Does the "custom hostnames using another CDN are not compatible" note bite while Azure still serves? | Phase 2    |
| Which redirect engine actually fires on custom-hostname traffic?                                     | Phase 3    |

If all three come out clean, the other three hosts are a repeat of Phases 1–5 with different names.

## Why bedingungsbaum

Measured 2026-11-30: `.de` and `.app` return **byte-identical** responses (1801 bytes, same
`<title>`) on `/`, on `/bedingungsbaum/` and on a nonsense path. The app is a catch-all SPA, so
whatever path arrives is served the same way on both sides. A path-preserving redirect cannot
produce a 404 here, which is exactly what you want from a first attempt. It also has no database,
no MCP endpoint, no runtime config and no Entra dependency.

## Before you start

**Access needed**

- Cloudflare: the account holding the `hochfrequenz.app` zone. An API token scoped
  **SSL and Certificates: Write** on that zone, plus **Workers Scripts: Edit** if you reach 3b.
- INWX: permission to edit records under `hochfrequenz.de`.
- Azure: read access to the `bedingungsbaum` Static Web App (for rollback, and for cleanup later).
- Cloudflare Zero Trust dashboard, only if you reach branch 3c.

**Shell setup.** Keep these out of shell history and out of git.

```bash
export CF_ZONE_ID='<zone id of hochfrequenz.app>'
export CF_API_TOKEN='<token>'
export CH='bedingungsbaum.hochfrequenz.de'
```

**Record what is there now**, so rollback has a target:

```bash
dig +short @1.1.1.1 bedingungsbaum.hochfrequenz.de CNAME
# expected today: white-cliff-0741d7b03.5.azurestaticapps.net.
```

## Phase 0 — the gate

**Do not skip this.** Everything that makes this mechanism worth building is path and query
preservation, and that rests on deep links surviving login, which has never been tested.

1. Fresh private window.
2. `https://ahb-tabellen.hochfrequenz.app/ahb/FV2504/55001`
3. Log in.
4. Where do you land?

Back on the deep link → carry on. On the landing page → **stop and re-read the memo**: the cheap
option becomes the right answer and this runbook is not worth executing.

(bedingungsbaum itself authenticates against Auth0 too, but ahb-tabellen is the host with real
path-shaped deep links, so it is the honest test.)

> **Result, 2026-12-07 (Kevin, manual click-through on `.app`):**
>
> - `ahb-tabellen` — lands back on the deep link. ✅ Gate passed; Option A goes ahead.
> - `ebd` — lands on the landing page. ❌ An app bug, not a redirect problem: the auth guard in
>   `src/routes/+layout.svelte` does `goto(\`${base}/\`)`for unauthenticated users and throws away
path and query,`loginWithRedirect()`passes no`appState`, and the callback strips the URL
back to `pathname`. `fristenkalender-frontend`has the same code.`AHahnB`(bedingungsbaum)
already round-trips`appState.targetUrl`.
> - Consequence: the redirect keeps the URL intact on all hosts; for ebd and fristenkalender
>   that only pays off once their deep-link restoration is fixed. Fix those before their cutover.

## Phase 1 — Cloudflare prep

Nothing user-visible happens in this phase. `.de` keeps being served by Azure throughout.

**1.1 Enable Cloudflare for SaaS on the zone.** Dashboard → the `hochfrequenz.app` zone → SSL/TLS →
Custom Hostnames. It is bundled with Free, Pro and Business plans and includes 100 custom hostnames.

> **Possible stop.** There are third-party reports that enabling it asks for payment details even
> below 100 hostnames. If it does, that is a budget conversation, not a technical one — note it and
> stop here rather than entering a card on your own authority.

**1.2 Create the fallback origin record.** Must be a **proxied** A/AAAA/CNAME in the `.app` zone.
Which value depends on the branch you take in Phase 3, so create it originless for now — this is
the documented pattern when a Worker is the origin:

| Type | Name          | Value   | Proxy   |
| ---- | ------------- | ------- | ------- |
| AAAA | `de-fallback` | `100::` | Proxied |

Single-label under `hochfrequenz.app`, per ADR-0007.

**1.3 Register it as the fallback origin.**

```bash
curl -sS -X PUT \
  "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/custom_hostnames/fallback_origin" \
  -H "Authorization: Bearer $CF_API_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"origin":"de-fallback.hochfrequenz.app"}' | jq .
```

A reply complaining `Origin should be a proxied A/AAAA/CNAME dns record` means 1.2 is not proxied.

**1.4 Create the CNAME target** — optional per the docs, but it is what the INWX records will point
at, and keeping it separate from the fallback means a future change of origin needs no INWX edit:

| Type  | Name          | Value                          | Proxy   |
| ----- | ------------- | ------------------------------ | ------- |
| CNAME | `de-redirect` | `de-fallback.hochfrequenz.app` | Proxied |

**1.5 Create the custom hostname with TXT validation.** TXT, not HTTP: HTTP validation needs the
hostname already pointing at Cloudflare, which would mean cutting over before the certificate
exists.

```bash
curl -sS -X POST \
  "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/custom_hostnames" \
  -H "Authorization: Bearer $CF_API_TOKEN" \
  -H 'Content-Type: application/json' \
  --data "{\"hostname\":\"$CH\",\"ssl\":{\"method\":\"txt\",\"type\":\"dv\"}}" | jq .
```

> **Decision point A.** If Cloudflare refuses the hostname — because it is on another CDN, because
> the zone is not eligible, or for any other reason — Option A is dead and the memo's Option B
> (one redirect App Service on Azure) or Option C (redirect in the apps) is the answer. Record the
> exact error before moving on.

**1.6 Read back both token pairs.** The POST reply often omits them; wait a few seconds and GET.

```bash
curl -sS "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/custom_hostnames?hostname=$CH" \
  -H "Authorization: Bearer $CF_API_TOKEN" \
| jq '.result[0] | {id, status, ssl_status: .ssl.status,
       acme: .ssl.validation_records,
       ownership: .ownership_verification}'
```

You need **two different** TXT records, and they are easy to confuse:

| Purpose            | Record name                                          | Source field                                      |
| ------------------ | ---------------------------------------------------- | ------------------------------------------------- |
| Certificate (DCV)  | `_acme-challenge.bedingungsbaum.hochfrequenz.de`     | `ssl.validation_records[].txt_name` / `txt_value` |
| Hostname ownership | `_cf-custom-hostname.bedingungsbaum.hochfrequenz.de` | `ownership_verification.name` / `.value`          |

Save the custom hostname id: `export CH_ID='<result[0].id>'`.

> **Result, 2026-12-07 (done via the dashboard, not the API):**
>
> - The zone lives in the Cloudflare account **"Joscha.metze@hochfrequenz.de's Account"**
>   (`1a03adc9aadcc2c4a5b4202ccbe26f7b`), Free plan. Custom Hostnames was available directly —
>   no payment prompt.
> - Created, both proxied: `AAAA de-fallback → 100::` and `CNAME de-redirect → de-fallback.hochfrequenz.app`.
>   Fallback origin `de-fallback.hochfrequenz.app` → **Active**.
> - **Decision point A passed:** `bedingungsbaum.hochfrequenz.de` was accepted as a custom hostname
>   (min TLS 1.2, TXT validation, default origin, CA SSL.com). Status: certificate
>   `Pending Validation (TXT)`, hostname `Pending (Error)` with "custom hostname does not CNAME to
>   this zone" — expected while the CNAME still points at Azure.
> - Cloudflare asks for **three** TXT records, not two — SSL.com issues two DCV tokens:
>
>   | Name                                                 | Value                                         |
>   | ---------------------------------------------------- | --------------------------------------------- |
>   | `_acme-challenge.bedingungsbaum.hochfrequenz.de`     | `EeeexrKAIHJyqRqZ2p_gUIqNaFwu3K6yKsfqKUVcivg` |
>   | `_acme-challenge.bedingungsbaum.hochfrequenz.de`     | `JeoX3_xUuwKeWy2MeZPz-kHucwUbezJkQbpYoh792iE` |
>   | `_cf-custom-hostname.bedingungsbaum.hochfrequenz.de` | `5a0f4aa4-3e5b-45bc-be3a-a3380342779c`        |
>
>   DCV tokens can rotate if validation stalls; re-read them in the dashboard before adding them
>   if more than a day has passed.

## Phase 2 — validation at INWX

Still nothing user-visible. The `bedingungsbaum` CNAME is **not** touched in this phase.

**2.1** Add the two TXT records from 1.6 at INWX, exactly as given.

> **2026-12-07:** all three TXT records added at INWX (TTL 3600; names relative to the zone, e.g.
> `_acme-challenge.bedingungsbaum`) and confirmed resolving at `ns.inwx.de` and `1.1.1.1`. The
> `bedingungsbaum` CNAME was not touched. Note the zone already holds `_acme-challenge.app` and
> `_cf-custom-hostname.app` — `app.hochfrequenz.de` was set up as a Cloudflare custom hostname
> before, somewhere; worth finding out where before assuming this is the first one.
>
> **Decision point B passed, 2026-12-07 16:13:** hostname and certificate both `Active` within
> minutes, while public DNS still points at Azure Static Web Apps. The "another CDN" note did not
> bite. The edge (`--resolve` to 104.21.93.90) presents `CN=bedingungsbaum.hochfrequenz.de`, issuer
> SSL.com "Cloudflare TLS Issuing ECC CA 4", and answers **522** — expected, since the fallback
> origin `100::` has nothing behind it and no redirect engine exists yet. Phase 3 is next.

**2.2** Poll until both are `active`:

```bash
curl -sS "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/custom_hostnames/$CH_ID" \
  -H "Authorization: Bearer $CF_API_TOKEN" \
| jq '.result | {status, ssl_status: .ssl.status}'
```

Ready means **both** `status: "active"` and `ssl.status: "active"`. The docs give no expected
duration. If it sits in `pending_validation`, re-check the TXT records resolve
(`dig +short @1.1.1.1 _acme-challenge.$CH TXT`); a `PATCH` with the same body as 1.5 forces a
re-check.

> **Decision point B.** Reaching `ssl.status: active` while Azure is still serving the hostname is
> the answer to the "another CDN" question. If it will not validate until the CNAME moves, you have
> a chicken-and-egg problem — go to branch 3c or fall back to Option B, and do **not** move the
> CNAME hoping it sorts itself out.

## Phase 3 — the redirect engine

Both `active` means Cloudflare will now answer for `bedingungsbaum.hochfrequenz.de` — but nothing
yet tells it to redirect. Pick an engine, and **test it before any DNS moves**:

```bash
CF_IP=$(dig +short @1.1.1.1 bedingungsbaum.hochfrequenz.app A | head -1)
curl -sS -o /dev/null -D - \
  --resolve "bedingungsbaum.hochfrequenz.de:443:$CF_IP" \
  'https://bedingungsbaum.hochfrequenz.de/bedingungsbaum/?formatversion=FV2504&x=1'
```

`--resolve` sets the connection IP, the SNI and the `Host` header together, so this exercises the
real edge path for the real hostname while public DNS still points at Azure. **This is the single
most useful command in this runbook** — it turns the cutover into something you have already seen
work.

Try the branches in this order.

### 3a — Bulk Redirect (10 minutes, try first)

Account-level, no code. Cloudflare's docs never say whether Bulk Redirects fire on custom-hostname
traffic, so this is a measurement, not a plan.

- Source: `bedingungsbaum.hochfrequenz.de/`
- Target: `https://bedingungsbaum.hochfrequenz.app/`
- `subpath_matching: true`, `preserve_path_suffix: true`, `preserve_query_string: true`,
  `status_code: 301`

Note `preserve_query_string` defaults to **false** — set it explicitly, or every bookmark loses its
query. Run the `--resolve` test. A correct `Location` with path and query intact → **done, go to
Phase 4.** No redirect → 3b.

> **Result, 2026-12-07: 3a works — Bulk Redirects DO fire on custom-hostname traffic.** 3b and 3c
> are not needed.
>
> - Account-level list `de_to_app` (in Joscha's account) with one entry:
>   `bedingungsbaum.hochfrequenz.de/` → `https://bedingungsbaum.hochfrequenz.app/`, 301,
>   preserve query string ✔, subpath matching ✔, preserve path suffix ✔, include subdomains ✘.
> - Rule `de-to-app legacy hostnames` → list `de_to_app`, enabled.
> - `--resolve` against 104.21.93.90, before any DNS change:
>   - `/bedingungsbaum/?formatversion=FV2504&x=1` → `301` →
>     `https://bedingungsbaum.hochfrequenz.app/bedingungsbaum/?formatversion=FV2504&x=1`
>   - `/` → `301` → `https://bedingungsbaum.hochfrequenz.app/`
>   - `/some/deep/path?a=1&b=two` → `301` → same path and query on `.app`
>   - `-L` ends at `200 https://bedingungsbaum.hochfrequenz.app/bedingungsbaum/?x=1`
>   - `.app` hosts unaffected; public `.de` still served by Azure.
> - For the other hosts: one more list entry each, no code. `/mcp` on ahb-tabellen needs its own
>   entry with status `308` (method and body preserved). That the more specific source URL wins over
>   the host-wide subpath entry is expected but **unverified** — test it with `--resolve` first.

### 3b — Worker on the custom hostname route

The Workers routes docs say a route pattern must include your own zone; the Cloudflare for SaaS
docs show `Route: vanity.customer.com` as a supported option. They contradict each other, so try it.

Route: `bedingungsbaum.hochfrequenz.de/*` on the `hochfrequenz.app` zone.

```js
const MAP = new Map([
  ['bedingungsbaum.hochfrequenz.de', 'bedingungsbaum.hochfrequenz.app'],
  ['ebd.hochfrequenz.de', 'ebd.hochfrequenz.app'],
  ['fristenkalender.hochfrequenz.de', 'fristenkalender.hochfrequenz.app'],
  ['ahb-tabellen.hochfrequenz.de', 'ahb-tabellen.hochfrequenz.app'],
  // Stage is NOT a TLD swap - the label moves. Mapped explicitly on purpose.
  ['ahb-tabellen.stage.hochfrequenz.de', 'ahb-tabellen-stage.hochfrequenz.app'],
]);

export default {
  fetch(request) {
    const url = new URL(request.url);
    const target = MAP.get(url.hostname);
    if (!target) return fetch(request); // never touch .app traffic

    url.protocol = 'https:';
    url.hostname = target;
    url.port = '';

    // /mcp carries an OAuth audience, not just a URL. 308 so method and body survive -
    // and note a redirect does not fix the audience; see the plan.
    const isMcp = url.pathname === '/mcp' || url.pathname.startsWith('/mcp/');

    return new Response(null, {
      status: isMcp ? 308 : 301,
      headers: { Location: url.toString(), 'Cache-Control': 'max-age=3600' },
    });
  },
};
```

The map covers all five hostnames from the start so the other three need only a route added, not a
code change.

> **If the dashboard rejects the route**, the documented alternative is a `*/*` route on the zone.
> **Do not take it.** `*/*` puts this Worker in front of all four production `.app` apps to
> redirect one legacy hostname — a free-tier request budget shared with every SPA asset load, and a
> blast radius four apps wide. Go to 3c instead.

### 3c — Traefik, via the tunnel

Most aligned with how this platform already works: the rules land in git, get reviewed, and are
exactly what would be used after a future zone move.

1. Repoint the fallback origin at the tunnel: make `de-fallback.hochfrequenz.app` a tunnel public
   hostname → `https://traefik:443` (No TLS Verify), and re-run 1.3.
2. **Change the tunnel's catch-all rule** from `http_status:404` to `https://traefik:443`
   (No TLS Verify). Required: Cloudflare forwards the original `Host:
bedingungsbaum.hochfrequenz.de`, which matches no public-hostname rule. Low risk — Traefik 404s
   unknown hosts anyway — but it is a real change to shared ingress, so make it deliberately.
3. Add `stacks/traefik/dynamic/de-redirects.yml` in `hf-apps-collection`:

```yaml
# 301s for the legacy *.hochfrequenz.de hostnames, reached via Cloudflare for SaaS
# custom hostnames on the hochfrequenz.app zone. See the de-to-app migration plan.
http:
  routers:
    de-redirect-bedingungsbaum:
      rule: 'Host(`bedingungsbaum.hochfrequenz.de`)'
      entryPoints: [websecure]
      middlewares: [de-redirect-bedingungsbaum@file]
      service: de-redirect-noop@file

  middlewares:
    de-redirect-bedingungsbaum:
      redirectRegex:
        regex: "^https?://bedingungsbaum\\.hochfrequenz\\.de/(.*)"
        replacement: 'https://bedingungsbaum.hochfrequenz.app/${1}'
        permanent: true

  services:
    # Never reached - the middleware answers first - but Traefik requires every
    # router to name a service.
    de-redirect-noop:
      loadBalancer:
        servers:
          - url: 'http://127.0.0.1:1'
```

4. Merge, then **press deploy in Dockhand** — merging does not deploy (ADR-0002).

Two notes. `scripts/check-stacks.sh` only inspects `stacks/*/compose.yaml`, so a file-provider
router like this is **not** covered by its exposure checks; the redirect has no backend, so that is
acceptable, but do not assume CI is watching it. And `security-headers@file` applies to every
router on the entrypoint, so the 301 will carry HSTS — which is correct here.

## Phase 4 — cutover

**4.1** At INWX, lower the TTL on the `bedingungsbaum` CNAME to **300** and wait out the old TTL
(an hour if it was 3600). Skipping this turns a 5-minute rollback into an hour-long one.

**4.2** Change the record:

|      | Value                                         |
| ---- | --------------------------------------------- |
| from | `white-cliff-0741d7b03.5.azurestaticapps.net` |
| to   | `de-redirect.hochfrequenz.app`                |

**4.3** Leave the Azure Static Web App and its custom domain binding **in place**. That is the
rollback.

## Phase 5 — verify

```bash
# 1. The redirect itself, with path and query intact
curl -sS -o /dev/null -D - \
  'https://bedingungsbaum.hochfrequenz.de/bedingungsbaum/?formatversion=FV2504&x=1' \
  | grep -iE '^(HTTP/|location:)'
# want: 301, and Location with /bedingungsbaum/ AND both query parameters

# 2. The whole journey ends at a working page
curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' -L \
  'https://bedingungsbaum.hochfrequenz.de/bedingungsbaum/?x=1'
# want: 200 https://bedingungsbaum.hochfrequenz.app/bedingungsbaum/?x=1

# 3. Certificate is valid for the .de name
echo | openssl s_client -connect bedingungsbaum.hochfrequenz.de:443 \
  -servername bedingungsbaum.hochfrequenz.de 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates

# 4. Root path too
curl -sS -o /dev/null -D - 'https://bedingungsbaum.hochfrequenz.de/' | grep -i '^location:'
```

Then: log in through the redirected URL once in a real browser, and update the Oh Dear monitor —
the `.de` check will now see a 301 and should either expect it or be retired in favour of `.app`.

> **Result 2026-12-07 (cutover + verify):** Deviated from 4.1: changed the value and set TTL 300
> in one edit instead of lowering the TTL an hour ahead. The pre-lowering only speeds up the
> switch; while caches still hold the old answer, visitors reach the working Azure site. Rollback
> speed depends on the new record's TTL, which is 300.
>
> - All three INWX nameservers, 1.1.1.1 and 8.8.8.8 answered `de-redirect.hochfrequenz.app.`
>   right away.
> - Through normal DNS: `/bedingungsbaum/?formatversion=FV2504` → 301 with path and query intact;
>   `-L` on `/` ends at 200 on `.app`; `.app` itself still 200.
> - Certificate: `CN=bedingungsbaum.hochfrequenz.de`, Cloudflare TLS Issuing ECC CA 4, valid until
>   2027-03-07 (auto-renewed by Cloudflare as long as the TXT records stay).
> - Still open: a browser login through the redirected URL, and the Oh Dear monitor.

## Rollback

One DNS change: set the `bedingungsbaum` CNAME at INWX back to
`white-cliff-0741d7b03.5.azurestaticapps.net`. With TTL at 300 it takes about five minutes.

Leave the Cloudflare custom hostname in place — it follows the CNAME, moves to a `Moved` state on
its own, and deleting it is not part of a rollback. Do **not** delete the Azure Static Web App or
its custom domain binding until the soak below has passed.

## After it is green

- Soak for a few days. Watch the access logs and Oh Dear.
- Then repeat Phases 1, 2, 4, 5 for `ebd.hochfrequenz.de` and `fristenkalender.hochfrequenz.de`
  (Phase 3 is already built; 3b needs a route, 3c needs a router block). Their paths are **not**
  catch-all like bedingungsbaum's — `ebd.hochfrequenz.de/some/deep/path` already 404s today — so
  spot-check real deep links on both sides before cutting each one over.

  > **Result 2026-12-07 (ebd + fristenkalender, same day, no soak):** Kevin confirmed
  > bedingungsbaum in a real browser and asked to continue right away.
  >
  > - Custom hostnames `ebd.hochfrequenz.de` and `fristenkalender.hochfrequenz.de` (TLS 1.2, TXT
  >   validation, default origin). ebd got two SSL.com tokens; fristenkalender was assigned Google
  >   Trust Services and needed only one `_acme-challenge` token. Five TXT records added at INWX
  >   (TTL 3600). Both certificates were issued within about 15 minutes.
  > - Two entries added to the `de_to_app` list, same settings as bedingungsbaum (301, query, subpath,
  >   path suffix). No new rule was needed.
  > - Edge test before the cutover: 301 with path and query intact for both, `-L` ends at 200 on
  >   `.app`.
  > - Cutover: both CNAMEs set to `de-redirect.hochfrequenz.app`, TTL 300, in one edit each. The
  >   INWX nameservers and 1.1.1.1 picked it up at once; some resolvers keep the old Azure answer
  >   for up to the old TTL of an hour, and those users still reach the working Azure site.
  > - The deep-link-after-login fixes (entscheidungsbaumdiagramme#786,
  >   fristenkalender-frontend#574) were **not yet deployed** at cutover. That costs nothing new:
  >   `.de` had the same bug, and the redirect keeps path and query, so once the fixes ship the
  >   deep links work end to end.

- `ahb-tabellen` goes **last**, and the dual-audience change for `/mcp` ships **before** its
  redirect, not with it.
  - Unlike the static apps, `.de` and `.app` are **separate deployments** here: `.de` is the
    frozen Azure App Service, and `.app` is the Compose stack in `hf-apps-collection`
    (`stacks/ahb-tabellen`, and `stacks/ahb-tabellen-stage` for `ahb-tabellen-stage.hochfrequenz.app`).
    That allows a real overlap: clients move to `.app` first, and `.de` is redirected afterwards.
  - Live on 2026-12-07: `.de` runs `v1.9.2` and `.stage.de` runs `v1.9.2-rc00` (both Azure),
    prod Compose runs `v2.0.0` and stage Compose runs `v2.0.0-rc02`. **None of them can parse an
    audience list**: each treats `a,b` as one audience and rejects every token.
  - The change is Hochfrequenz/ahb-tabellen#1110; its PR body has the full rollout. In short:
    1. Release #1110.
    2. Stage: bump `stacks/ahb-tabellen-stage` to an rc containing #1110 and deploy. Register
       `https://ahb-tabellen-stage.hochfrequenz.app/mcp` in Auth0. In its `.env`, set
       `MCP_AUTH0_AUDIENCE=…hochfrequenz.de/mcp,…-stage.hochfrequenz.app/mcp` and
       `MCP_RESOURCE=…-stage.hochfrequenz.app/mcp`, deploy, test a client.
    3. Prod: bump `stacks/ahb-tabellen` to the first release containing #1110 and deploy. Register
       `https://ahb-tabellen.hochfrequenz.app/mcp` in Auth0, copying the `.de` API's settings
       (offline access, consent, client access) instead of taking the defaults. In its `.env`,
       set `MCP_AUTH0_AUDIENCE=…de/mcp,…app/mcp` and `MCP_RESOURCE=…app/mcp`, deploy, log in once
       end to end.
    4. Leave Azure `.de` and `.stage.de` untouched; never give them an audience list.
    5. Announce the `.app` URLs and let Auth0 clients reconfigure.
    6. Then redirect both `.de` hosts with Phases 1, 2, 4 and 5 above, with these differences:
       - In Phase 4.2 the "from" values are the App Service targets,
         `ahb-tabellen20188ac4.azurewebsites.net` (prod) and
         `ahb-tabellen1c6d8f3e.azurewebsites.net` (stage), not `…azurestaticapps.net`.
       - In Phase 4.3 keep the **App Service** and its custom-domain binding as the rollback.
       - Add four `de_to_app` entries, a `301` for the host and a `308` for `/mcp` each:
         `ahb-tabellen.hochfrequenz.de` → `ahb-tabellen.hochfrequenz.app`, and
         `ahb-tabellen.stage.hochfrequenz.de` → `ahb-tabellen-stage.hochfrequenz.app`. The
         stage one is not a TLD swap: `.stage.` becomes `-stage.`.
    7. Later, drop the `.de` audience from both `.env` files.

    A Compose `.env` change only takes effect after a Dockhand deploy (merging hf-apps-collection
    doesn't deploy, see its ADR-0002). After each deploy, check that
    `/.well-known/oauth-protected-resource/mcp` advertises the expected `resource`.

    Only the Auth0 audience is tied to the hostname. The **Copilot 365 agent (Entra) is out of
    scope**: Entra MCP auth isn't live anywhere today, and the compose files don't pass
    `MCP_ENTRA_*` to the container. Moving it to `.app` is its own change (compose wiring, the
    two env vars, and the Copilot Studio Server URL).

  - Don't count on the `/mcp` redirect to carry MCP sessions across. Fetch drops the
    `Authorization` header on a cross-origin redirect, so a client still configured with `.de`
    arrives at `.app` without its token. Clients have to be reconfigured before the redirect.

  > **Result, 2026-12-07 — website moved, `/mcp` kept on Azure (Phase 3b instead of 3a).**
  >
  > - Both Compose stacks run `v2.1.0` (Hochfrequenz/hf-apps-collection#21; prod also seeds DB
  >   `v2026.11.19.1`). Their `.env` is unchanged, so MCP auth on `.app` is as before.
  > - Custom hostname `ahb-tabellen.hochfrequenz.de` on `hochfrequenz.app`, TXT validation at
  >   INWX (`_acme-challenge.ahb-tabellen` ×2, `_cf-custom-hostname.ahb-tabellen`), SSL.com
  >   certificate valid until 2027-03-07.
  > - **Not** in the `de_to_app` list: Bulk Redirects run before Workers and would catch `/mcp`.
  >   Instead Worker `ahb-tabellen-de-redirect` on route `ahb-tabellen.hochfrequenz.de/*` (zone
  >   `hochfrequenz.app`, fail closed): `/mcp`, `/mcp/*` and
  >   `/.well-known/oauth-protected-resource[/*]` are proxied to
  >   `ahb-tabellen20188ac4.azurewebsites.net`; every other path gets a `301` to `.app` with path
  >   and query. Exact match, because the SPA has a `/mcp-integration` page.
  > - CNAME `ahb-tabellen` → `de-redirect.hochfrequenz.app`, TTL 300. Rollback: set it back to
  >   `ahb-tabellen20188ac4.azurewebsites.net` (the App Service is untouched).
  > - Still open: the #1110 rollout (Auth0 API for `.app`, `.env` list and `MCP_RESOURCE`,
  >   announcement), then swap the Worker for two `de_to_app` entries. `ahb-tabellen.stage.…de`
  >   is not moved yet.

- Only once all four are quiet: remove the `.de` custom domains from Azure, delete the Static Web
  Apps and the ahb-tabellen App Services, and drop the `.de` origins from Auth0.

## What this does not fix

The MCP audience, the one forced re-login, and per-origin `localStorage`. All three are independent
of the redirect — see the migration plan.
