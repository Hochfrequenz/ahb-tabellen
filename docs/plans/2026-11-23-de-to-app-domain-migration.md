# Moving the HF apps from `hochfrequenz.de` to `hochfrequenz.app`

Status: draft for discussion · written 2026-11-23 · updated 2026-11-30

Goal: serve all four user-facing apps from `*.hochfrequenz.app` on the Compose platform
([hf-apps-collection](https://github.com/Hochfrequenz/hf-apps-collection)) and stop maintaining the
Azure App Services, with as little disruption to users as possible.

Changed on 2026-11-24: Auth0 is done (was the gating auth item). Two new blockers surfaced — the
two platforms now serve **different datasets**, and the Azure line is still receiving releases from
a branch that is not `main`. The recommended per-app ordering has been reversed.

## Where things actually stand

Measured 2026-11-24 via `/version` and `/api/datenstand`:

| App tier           | `*.hochfrequenz.de` (Azure)    | `*.hochfrequenz.app` (Compose) |
| ------------------ | ------------------------------ | ------------------------------ |
| ahb-tabellen prod  | `v1.9.2` · data **19.11.2026** | `v1.9.1` · data **06.08.2026** |
| ahb-tabellen stage | `v1.9.2-rc00` · **19.11.2026** | `v2.0.0-rc00` · **06.08.2026** |

`bedingungsbaum`, `ebd` and `fristenkalender` are live on both TLDs.

## Blocker 1: the two platforms serve different data

`.de` is **three and a half months ahead** of `.app`. Cutting over today would roll customers'
data _backwards_ — silently, because the app looks perfectly healthy either way. This is the worst
user-visible outcome available in this migration and the first thing to fix.

The cause is structural rather than an oversight. **`v1.9.2` is not on `main`.** It sits on a
maintenance branch that still tracks `src/server/data/ahb.db.encrypted.7z`, still builds the old
self-building image, and — because the workflow file _at that tag_ predates
[#985](https://github.com/Hochfrequenz/ahb-tabellen/pull/985) — still has the Azure deploy jobs
enabled. `main`'s `deploy.yml` has them at `if: false`, so the two disagree. The
`chore(db): update database to v2026.11.19.0` commit landed on that line, so Azure picked the new
database up automatically, while the Compose stacks stay pinned to `v2026.08.06.0` by digest.

So there are two product lines drifting apart:

|                             | feeds                       | image                          | database                                     |
| --------------------------- | --------------------------- | ------------------------------ | -------------------------------------------- |
| `v1.9.x` / `v1.10.x` branch | Azure, automatically on tag | old self-building, DB baked in | updated automatically by `xml-migs-and-ahbs` |
| `main` (`v2.0.x`)           | Compose, by digest bump     | slim, DB from a volume         | bumped by hand in the stack                  |

Until that is resolved the migration has a moving target: every database release widens the gap
again. Decide whether the `v1.9.x` line is frozen to security fixes only, and make the database
flow one-way into the Compose stacks.

## Blocker 2: `.de` cannot be served or redirected by the new platform

Ingress on the new platform is a **Cloudflare Tunnel** (ADR-0004): `cloudflared` reaches Traefik on
the internal `proxy` network, Cloudflare terminates public TLS, and Traefik holds no ACME
configuration and no certificate storage at all.

A Cloudflare Tunnel can only publish hostnames in a zone **in the same Cloudflare account**. And:

```
hochfrequenz.app   NS  jill.ns.cloudflare.com, jake.ns.cloudflare.com     <- Cloudflare
hochfrequenz.de    NS  ns.inwx.de, ns2.inwx.de, ns3.inwx.eu               <- INWX
```

This is a DNS decision, not an app decision, and it gates the whole user-facing half.

**A. Move the `hochfrequenz.de` zone to Cloudflare.** **Off the table as of 2026-11-30** — the
business decided against it. It was strategically probably right and operationally the largest blast
radius in this document: that zone carries company email (MX, SPF, DKIM, DMARC) and every other
service on the domain. It deserves its own project with a full record inventory and a TTL-lowering
window, not a slot in an app cutover. Everything below is written on the assumption that it does not
happen in this migration.

**B. Delegate a subdomain to Cloudflare.** Does not help. Checked against Cloudflare's own docs on
2026-11-30: subdomain zones are **Enterprise only** (an earlier draft of this document said Business,
which was wrong), and partial — CNAME — zone setups need Business or Enterprise.

**C. Keep `.de` where it is and redirect from Azure.** Replace each App Service's container with a
redirect-only image that 301s to the `.app` hostname, preserving path and query. The DNS does not
change, the Azure-managed certificate keeps working, and the apps stop being maintained on Azure.
Cost is the B1 plans kept alive purely to redirect — a very different maintenance burden from
running the real app on them.

**Superseded on 2026-11-30 — see "Redirect mechanism" below.** With A off the table and C measured
to be impossible on Static Web Apps, the live candidate is **Cloudflare for SaaS custom hostnames on
the `hochfrequenz.app` zone**, which keeps `hochfrequenz.de` at INWX and changes four CNAMEs. When
and if the zone does land on Cloudflare, the redirects move into Traefik as a `redirect-regex`
middleware in `stacks/traefik/dynamic/` and Azure switches off entirely.

## Sequence

Applies to every Compose change below: **merging does not deploy.** `hf-apps-collection` has no
deploy workflow — the only CI there is `checks.yml`. Stacks reach the VM through Dockhand, and
ADR-0002 is explicit that "deploys are a button press against a reviewed commit". So each step
needs someone to press it at `dockhand.hochfrequenz.app`, which is Entra-gated and root-equivalent
(it holds a read-write Docker socket, a documented exception to ADR-0018). Budget that round trip
into every step, and verify afterwards rather than assuming the merge was the deploy.

### 1. Close the data gap

**Stage only** — correcting an earlier draft of this document, which said "both Compose stacks".
Prod has no seed job to bump: `stacks/ahb-tabellen/compose.yaml` still runs the pre-#985 image that
decrypts its own archive at startup, so prod's data gap closes as part of step 2, not here.

Bump the `ahb-tabellen-db` seed job to `v2026.11.19.0` with its digest, and bump `AHB_DB_VERSION`
**in the same commit**. That second bump is load-bearing, and the stack's own comment says why:
without a change to the app service's own definition, `docker compose up -d` leaves the running
container alone and it keeps its open file descriptor on the replaced, now-unlinked database — the
deploy reports success while the app serves the old dataset.

**Done and verified on 2026-11-24.** Merged in
[hf-apps-collection#16](https://github.com/Hochfrequenz/hf-apps-collection/pull/16) and rolled out
via Dockhand. `ahb-tabellen-stage.hochfrequenz.app` now reports `19.11.2026`, `/readiness` is 200,
and a real AHB query (`/api/ahb/FV2504/55001`) returns 200 with a full payload — so the re-seed
took effect and the app is healthy on the new dataset, not merely reporting a new date.

Prod on `.app` remains on `06.08.2026`, by design: it has no seed job and closes in step 2.

Note `v2026.11.19.0` is published as an OCI image index with a provenance attestation, where
`v2026.08.06.0` was a single plain manifest. The pin is the index digest, which is what Docker
resolves before selecting `linux/amd64`.

Independent of everything else below, and worth doing on its own merits.

### 2. Get prod on `.app` onto the slim image

Tracked as [hf-apps-collection#10](https://github.com/Hochfrequenz/hf-apps-collection/issues/10).
**Written and tested in
[hf-apps-collection#17](https://github.com/Hochfrequenz/hf-apps-collection/pull/17), deliberately
left as a draft** — the stack is complete and its CI is green, but two gates below are not the
stack's to close.

What it does: adds the `ahb-tabellen-db` seed job on the same database digest stage runs, sets
`AHB_DB_PATH` / `AHB_DB_VERSION`, moves the app to `v2.0.0-rc01` by digest, applies the full
hardening baseline (`read_only`, 512m, `/readiness` with a 30 s start period instead of 300 s),
and fills in the `APP_*` runtime configuration — including `APP_FRISTENKALENDER_BASE_URL`, which
the old stack omitted entirely. `DB_7Z_ARCHIVE_PASSWORD` is dropped.

Verified by running that exact configuration: seed job populated a fresh volume,
`/readiness` 200 **six seconds** after start, `/config.js` rendering only the production values,
`/api/datenstand` `19.11.2026`, and a real AHB query returning a full payload.

**Gate 2a — the Microsoft login button cannot work in production.** There is no production Entra
app registration (`entraEnabled` is set on stage alone), so `environment.prod.ts` carries zero-GUID
placeholders. And the button is not gated: `login-button.component.html` and the landing page both
render "Mit Microsoft anmelden" unconditionally, with no check on `entraClientId`. `v1.9.1` has no
Entra code at all, so moving prod to the v2 image **introduces** a visible broken login option.
**Gated and merged in [#1096](https://github.com/Hochfrequenz/ahb-tabellen/pull/1096)** (2026-11-24), which hides the button where no registration exists — completing a policy `app.config.ts` already states ("Entra is the optional second provider, so a failure here … must degrade to Auth0-only"), since MSAL init failure is already caught and the app already continues on Auth0 alone. Provisioning a production registration remains the fuller fix and is still open. Note the MCP side already fails closed when a provider is half-configured; the SPA login
button has no equivalent, and that asymmetry is the bug. Related to #1095.

**Gate 2b — cutting the release, which now also closes 2a.** There is no final `v2.0.0`, and
nothing on the `v1.9.x` line can run in this stack at all. The pin in #17 is `v2.0.0-rc01`, which
**predates the gate commit** — so merging #1096 did not by itself make #17 safe to deploy; the pin
has to move to a release that contains the gate. `main` is now 11 commits ahead of rc01, including
the gate and `fix: resolve the Bedingungsbaum hint when tools register, not at import`.

So the two gates have collapsed into one action: cut a release from `main` and move the pin to it.

**`v2.0.0-rc02` was cut on 2026-11-24** at the #1096 merge, carrying the gate and the
Bedingungsbaum hint fix, and stage was bumped to it in
[hf-apps-collection#18](https://github.com/Hochfrequenz/hf-apps-collection/pull/18) (merged,
awaiting the Dockhand press). The gate was verified against that exact digest by reading the
rendered DOM: the Microsoft button is absent without `APP_ENTRA_*` (production's shape) and
present with the stage values, with the audience hint following the button in both directions.
Note this needs `?realauth=1` on localhost — otherwise the dev auth stub auto-authenticates and
neither button renders, which would make the gate look like it works when nothing was tested.

**`v2.0.0` was cut on 2026-11-24** from the same commit as rc02, and
[hf-apps-collection#17](https://github.com/Hochfrequenz/hf-apps-collection/pull/17) now pins it
and is out of draft — both gates closed. Note the `v2.0.0` and rc02 _images_ are not identical
even though their source is: `VERSION` and `BUILD_DATE` are baked in as build args, so the
difference is confined to what `/version` reports.

**What is left is a rollout, not a change.** Both #17 and #18 need the Dockhand press; until then
stage runs rc00 and prod runs v1.9.1. Afterwards prod should report `v2.0.0`, Datenstand
`19.11.2026`, and no Microsoft sign-in button.

This matters more than it looks. `v1.9.1` predates #985, so it has no `/config.js` and no runtime
configuration: its bundle was compiled from `environment.prod.ts`, whose sibling links and API URL
point at `*.hochfrequenz.de`. Confirmed — `GET /config.js` on `ahb-tabellen.hochfrequenz.app`
returns SPA fallback HTML, not a config script. **Prod on `.app` is not a mirror of prod on `.de`;
it is the same old `.de`-flavoured app answering on a `.app` name.**

### 3. Decide the fate of the `v1.9.x` line

See Blocker 1. Without this, steps 1 and 2 are undone by the next database release.

### 4. Entra

~~Auth0~~ is **done as of 2026-11-23**. All four frontends share one production client,
`VSkXGqlTD7Rf5Q4n9a0h00rInEyL2ZQj`, which makes it a single chokepoint for every app.
`ebd.hochfrequenz.app` and `fristenkalender.hochfrequenz.app` were missing and returned "Callback
URL mismatch" (Hochfrequenz/entscheidungsbaumdiagramme#770); both were added and re-verified across
all three fields — Allowed Callback URLs, Allowed Logout URLs, Allowed Web Origins. Every
`*.hochfrequenz.de` origin and all four `*-stage.hochfrequenz.app` origins on client `Hku0…`
already passed. Nothing outstanding.

Entra is still open, tracked as
[#1095](https://github.com/Hochfrequenz/ahb-tabellen/issues/1095), with two parts. `infra/index.ts`
builds the SPA redirect URI from a **single-element** array and `Pulumi.stage.yaml` still sets
`appBaseUrl` to the `.de` host, so Entra sign-in on `ahb-tabellen-stage.hochfrequenz.app` is
probably broken — and the overlap needs **both** URIs registered at once, so that array has to take
a list. Separately, those app registrations are provisioned by `infra/index.ts`, the Azure stack
this plan deletes; they outlive Azure, so rehoming them has to happen **before** the teardown, not
as part of it.

### 5. Accept both MCP audiences

See "What actually bites users" below. A redirect cannot fix an audience.

### 6. Cut over, per app

Register both origins first so a user mid-session is not broken, then switch `.de` to redirect
(option C) preserving path and query, `301` for the SPA. Announce, then watch Oh Dear and the
access logs. Keep the redirects up indefinitely; remove `.de` from Auth0 and Entra only once
telemetry is quiet.

**Order: prove the mechanism on `ebd` or `fristenkalender` first, and bring `ahb-tabellen` over
last.** This reverses the advice in the first draft of this document, which said to do the hardest
app first on the theory that the rest would then be mechanical. That was wrong: `ahb-tabellen` is
the only app with a database, an MCP endpoint, runtime configuration and an Entra dependency, so it
carries four prerequisites the others do not. The genuine unknown is the redirect and DNS mechanism
itself, and that is cheapest to prove on a static SPA with none of those.

### Stage

Stage `.de` is internal-only, so an announcement is cheaper than a redirect: tell people the URL is
`https://ahb-tabellen-stage.hochfrequenz.app`, remove the INWX record, delete the Azure stage App
Service and `stage` Pulumi stack, and drop the stage `.de` origins from Auth0 and Entra. Note stage
`.de` is **not** dead — an earlier draft of this document said it was, on the strength of a 503 on
every path on 2026-11-23. It has since been redeployed as `v1.9.2-rc00` and is healthy. It is also
subject to the same data gap as prod.

## What actually bites users

**MCP clients, which a redirect cannot fix.** Prod's `mcpAuth0Audience` is
`https://ahb-tabellen.hochfrequenz.de/mcp`. That string is an OAuth token audience and resource
identifier, not a URL a client follows, so existing MCP clients and the Copilot 365 agent break on
an audience change regardless of any HTTP redirect. The backend needs to accept **both** audiences
during the overlap — the same shape as the dual-issuer work in
[#951](https://github.com/Hochfrequenz/ahb-tabellen/issues/951) — with an announced retirement date
for the `.de` one. If `/mcp` is ever redirected rather than dual-audienced, use `308` and not
`301`, so method and body survive.

**Deep links, if they survive login — which is untested.** Path- and query-preserving 301s are the
single highest-value piece of this migration, and the entire value rests on the app restoring the
deep link after authentication. The notes on
Hochfrequenz/entscheidungsbaumdiagramme#770 observed that a deep link opened without a session
lands on the landing page and the `redirect_uri` is the bare origin, and that whether the link is
restored after a successful login was never checked. **Test this before relying on redirects.** If
it does not survive, every redirected bookmark drops the user on the landing page and the main
benefit evaporates.

Note the hostnames are not a clean TLD swap in both tiers:

| from                                 | to                                        |
| ------------------------------------ | ----------------------------------------- |
| `ahb-tabellen.hochfrequenz.de`       | `ahb-tabellen.hochfrequenz.app`           |
| `ahb-tabellen.stage.hochfrequenz.de` | `ahb-tabellen-**stage**.hochfrequenz.app` |

Prod is a TLD swap; stage restructures `.stage.` into a `-stage` suffix. A naive regex that only
rewrites the TLD produces `ahb-tabellen.stage.hochfrequenz.app`, which does not exist. Map hosts
explicitly.

**One re-login, unavoidable.** The two domains are different sites to a browser, so tokens and
`localStorage` do not cross. Users get bounced through Auth0 once. It should be a flash rather than
a password prompt, since the Auth0 session lives at `auth.hochfrequenz.de` independently of the app
origin — but on Safari and other ITP browsers the silent-renew iframe will fail and the redirect
will be visible. Anything the app keeps per-origin (recent Prüfi queries, preferences) is lost and
cannot be carried across origins without a handoff hack that is not worth building.

## Redirect mechanism: what was measured (2026-11-30)

Two candidate mechanisms were tested empirically. Both are **ruled out**, which leaves this the
least-settled part of the migration.

**INWX registrar forwarding (the `URL` pseudo-record) — HTTP only.** Path and query are preserved
perfectly (`http://redirect-test.hochfrequenz.de/ebd/?formatversion=FV2504&ebd=E_0004` → 301 to the
identical path and query on `.app`), and 301 is the default. But port 443 gives `ECONNREFUSED` on
both the hostname and the raw forwarder IP — no TLS listener at all, not a certificate still
provisioning. That is fatal, because `ebd.hochfrequenz.de` sends
`strict-transport-security: max-age=10886400; includeSubDomains; preload`: any browser that has
visited it in the last 126 days refuses to issue plain HTTP and so never reaches the forwarder.
Those are exactly the returning users whose bookmarks the redirect exists to rescue.

Two nuances, checked 2026-11-30 so nobody reasons from the wrong version. `hochfrequenz.de` is
**not** in the HSTS preload list — hstspreload.org reports `status: unknown`, so the `preload`
directive in the header is a claim, not membership; first-time visitors would reach the forwarder.
And `ahb-tabellen.hochfrequenz.de` sends **no** HSTS header at all, so forwarding would technically
work on that one host — at the price of a plaintext hop carrying the full URL and a mechanism that
behaves differently there than on the other three. Neither nuance rescues the option.

**Azure Static Web Apps `routes` — drops the path.** Measured on a preview deployment
(Hochfrequenz/entscheidungsbaumdiagramme#776) with an exact-route control to rule out the
alternative explanation:

| route         | target configured                | `Location` returned                           |
| ------------- | -------------------------------- | --------------------------------------------- |
| exact control | `…/control-target`               | `https://ebd.hochfrequenz.app/control-target` |
| `/…-bare/*`   | `https://ebd.hochfrequenz.app`   | `https://ebd.hochfrequenz.app/`               |
| `/…-slash/*`  | `https://ebd.hochfrequenz.app/`  | `https://ebd.hochfrequenz.app/`               |
| `/…-star/*`   | `https://ebd.hochfrequenz.app/*` | `https://ebd.hochfrequenz.app/*`              |

External redirects work — the control returns the right target — but wildcard rules do not append
the matched path, drop the query string, and emit a literal `*`. Microsoft's docs are silent on
this; it is now measured.

**The zone move was ruled out by the business on 2026-11-30**, so the option set was reworked.
Measurements and the full comparison live in a separate decision memo written for the discussion
with Joscha; this is the summary.

Two further mechanisms were checked against Cloudflare's docs and ruled out: **partial (CNAME) zone
setup** needs a Business plan, and **subdomain zones** are Enterprise only.

Three options remain:

1. **Cloudflare for SaaS custom hostnames on the `hochfrequenz.app` zone** — recommended. Each `.de`
   hostname is added as a custom hostname to the Cloudflare zone we already run; Cloudflare issues
   and renews its certificate; a ~20-line Worker does the path- and query-preserving 301. At INWX
   this is one CNAME plus two TXT records per host — no MX, SPF, DKIM, DMARC or
   `auth.hochfrequenz.de` record is touched. Cost €0: Cloudflare for SaaS is bundled with Free, Pro
   and Business plans and includes 100 custom hostnames; we need four. Confirmed in the docs: the
   origin receives the **original** `Host` header (so Traefik could do the redirect instead of a
   Worker), a `*/*` Worker route matches custom-hostname traffic, and the zero-downtime switchover
   order is pre-validate → issue cert → move CNAME. Open: whether Redirect Rules apply to custom
   hostnames is undocumented, and the docs' "custom hostnames using another CDN are not compatible"
   note should be proven on the first host rather than assumed.
2. **One redirect App Service on Azure** holding all four `.de` names as custom domains with
   Azure-managed certificates, running a 2 MB nginx image. Same DNS blast radius, full control of
   the rule set — which matters for `/mcp`, where a `308` is needed so method and body survive. Costs
   a B1 plan (~€13/mo) or nothing if the existing `ahb-tabellen` plan is reused. Keeps an Azure
   footprint alive exactly when the goal is to retire Azure. Note the B1 flakiness documented under
   "Operational pitfalls" is caused by the 1.17 GB self-building image, not by App Service, so this
   would be a safe use of it.
3. **Redirect inside the apps**, no DNS change at all: a hostname check in each SPA's bootstrap
   rewriting to `.app` with `pathname + search + hash`, and real nginx 301s in `ahb-tabellen`'s
   existing container. €0, ships this week, needs nobody outside the dev team. Client-side on the
   three SWAs, so no SEO transfer and no redirect for non-JS clients — which matters less than it
   looks, since only `ahb-tabellen` has `allowSearchIndexing: true` and that host gets a real 301.
   Also note the dormant footer-link PRs: those repos' next deploy swings footers to `.app` anyway,
   so this is the deploy they need regardless.

**A step-by-step runbook for that first host exists:**
[2026-11-30-de-to-app-redirect-runbook.md](./2026-11-30-de-to-app-redirect-runbook.md). It is written
as a spike with explicit decision points, because three Cloudflare behaviours are unverified and
proving them on the cheapest host is the whole reason to start there.

**Recommendation: 1, proven on `bedingungsbaum` first, with 3 as the fallback if it stalls.** Option 1
is the only one whose work survives a later zone move — the custom hostnames become ordinary records
and the Worker becomes the Traefik middleware.

**Do step 0 first.** Everything that makes 1 and 2 worth more than 3 is path and query preservation,
and that rests entirely on deep links surviving login, which is still untested (see "Known unknowns").
If they do not survive, the honest answer is option 3 plus an announcement, and the real work is
fixing deep-link restoration in the app.

## Operational pitfalls

- **Azure is not a safe fallback.** Prod runs the self-building image that decrypts an 84 MB
  archive into 1.17 GB and runs a full Angular build at startup. Azure stage returned 503 on every
  path on 2026-11-23 for exactly that reason — it does not reliably survive a container recycle on
  a B1 plan within the 300 s start limit. Prod is customer-facing on the same architecture. That is
  a live risk independent of this migration, and it argues against treating Azure as something that
  can be left warm indefinitely.
- **One box carries everything on `.app`.** All traffic goes through a single `cloudflared` on one
  Hetzner CX22 — 2 vCPU, 4 GB RAM, 40 GB disk — shared with Authentik, Traefik, umami and
  monitoring. Moving all production traffic there has not been capacity-tested, and each
  `ahb-tabellen` tier wants a 1.17 GB database volume on that 40 GB disk. Worth a deliberate look
  before prod lands, not after.
- **The cross-app link PRs are merged but dormant.** As of 2026-11-23 every repo's footer links
  point at `*.hochfrequenz.app`, but only in source — they take effect on each app's next deploy.
  So an unrelated redeploy of `AHahnB`, `ebd` or `fristenkalender` will silently swing its footer
  to `.app` before anyone intends it.
- **Rollback.** Keep Azure able to serve, and leave the Pulumi config — including
  `db_7z_archive_password` — in place until the Compose stacks have carried production traffic. The
  Entra registrations live in that same stack (#1095), so an early `infra/` teardown is not just a
  lost rollback but a loss of login.
- **SEO.** Prod has `allowSearchIndexing: true`. Use `301`, not `302`, and file a change of address
  in Google Search Console. Canonical tags derive from `APP_BASE_URL`, so they follow automatically
  once that is the `.app` value.
- **`.app` is HSTS-preloaded.** Browsers refuse plain HTTP to it outright, with no upgrade. Grep
  the repos, docs and any partner integrations for hardcoded `http://` before cutover.
- **Oh Dear** monitors are per-URL; add `.app` and retire `.de` as each app moves.
- **`scripts/check-stacks.sh`** enforces stack invariants in CI (ADR-0019). Any new or changed
  router has to satisfy it.
- **`ghcr.io/hochfrequenz/ahb-tabellen` is a public package**, verified by fetching its image index
  anonymously with no credentials. Unrelated to this migration, but the stage stack comments
  `# Private image; pull auth is ambient (ADR-0015)` about it, which is wrong and has probably been
  reasoned from. Worth a deliberate decision on that package's visibility.

## Known unknowns

Stated plainly so nobody treats them as settled:

- **Entra breakage is unconfirmed.** A `login.microsoftonline.com/authorize` probe could not
  distinguish a registered redirect URI from an unregistered one — it accepted a deliberately bogus
  URI just as readily — so it has no discriminating power. This needs a click-through in a browser.
  (The Auth0 equivalents _are_ probeable; the closing comment on #770 records the signals that work
  and the PKCE trap that makes a passing result look like a failure.)
- **How `v1.9.2-rc00` reached Azure stage.** Its pipeline run is recorded as failed, yet stage
  serves that version. Something there does not add up and it is worth understanding before relying
  on the Azure deploy path for a rollback.
- **Whether deep links survive login** — see above. Untested on either domain.

## The other three apps

`bedingungsbaum`, `ebd` and `fristenkalender` are simpler: static SPAs with no database, no MCP
endpoint and no runtime-config dependency. They follow the same cutover sequence, and per step 6
one of them should go first to prove the mechanism.
