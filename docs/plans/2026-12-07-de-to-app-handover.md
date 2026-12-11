# Handover: `.de` → `.app` migration

Written 2026-12-07 to continue the work from another machine/account. Self-contained: everything
needed to pick up without the originating chat session. The MCP audience thread is **parked** — see
"Parked" at the end.

Two companion documents hold the detail:

- [2026-11-23-de-to-app-domain-migration.md](./2026-11-23-de-to-app-domain-migration.md) — the plan
  (406 lines): current state, both blockers, the full option comparison, operational pitfalls,
  known unknowns.
- [2026-11-30-de-to-app-redirect-runbook.md](./2026-11-30-de-to-app-redirect-runbook.md) — the
  step-by-step runbook (361 lines) for proving the mechanism on one host.

**Both are untracked in the local checkout.** They only exist on the laptop they were written on
until they are committed and pushed. That is step 0 of this handover.

---

## The goal

Serve all four user-facing apps from `*.hochfrequenz.app` on the Compose platform
([hf-apps-collection](https://github.com/Hochfrequenz/hf-apps-collection)) and stop maintaining the
Azure App Services, with minimal disruption for users. Four hostnames are in scope:

| host                              | app                   | notes                                           |
| --------------------------------- | --------------------- | ----------------------------------------------- |
| `bedingungsbaum.hochfrequenz.de`  | bedingungsbaum (SWA)  | catch-all routing; the chosen first host        |
| `ebd.hochfrequenz.de`             | ebd (SWA)             | **not** catch-all — deep paths already 404      |
| `fristenkalender.hochfrequenz.de` | fristenkalender (SWA) | not catch-all                                   |
| `ahb-tabellen.hochfrequenz.de`    | ahb-tabellen          | the complicated one: DB, `/mcp`, runtime config |

`mako-prozesse.hochfrequenz.de` is **not** in scope — it resolves to Squarespace.

## What changed on 2026-11-30

The **Cloudflare zone move for `hochfrequenz.de` was ruled out by the business.** That was the
leading candidate, so the option set was reworked from scratch. The zone stays at INWX; DNS for
`hochfrequenz.de` continues to be served by `ns.inwx.de`, `ns2.inwx.de`, `ns3.inwx.eu`.

## Mechanisms already ruled out — do not re-litigate

Each of these was measured, not assumed:

- **INWX registrar forwarding** (the `URL` pseudo-record) — preserves path and query perfectly, but
  there is **no TLS listener at all** on port 443 (`ECONNREFUSED` on both the hostname and the raw
  forwarder IP). `ebd.hochfrequenz.de` sends an HSTS header with `max-age=10886400`, so any browser
  that visited in the last 126 days never even tries plain HTTP. Fatal.
- **Azure Static Web Apps `routes`** — wildcard rules do **not** append the matched path, drop the
  query string, and emit a literal `*`. Measured on a preview deployment with an exact-route control
  to rule out the alternative explanation. Microsoft's docs are silent on this.
- **Cloudflare partial (CNAME) zone setup** — requires a Business plan.
- **Cloudflare subdomain zones** — Enterprise only.

Two HSTS nuances worth keeping straight, checked 2026-11-30: `hochfrequenz.de` is **not** in the
HSTS preload list (hstspreload.org reports `status: unknown`, so the `preload` directive in the
header is a claim, not membership), and `ahb-tabellen.hochfrequenz.de` sends **no** HSTS header at
all. Neither nuance rescues the ruled-out options.

## The recommendation

**Cloudflare for SaaS custom hostnames on the `hochfrequenz.app` zone**, proven on
`bedingungsbaum` first, with the in-app redirect as the fallback if it stalls.

Each `.de` hostname is added as a custom hostname to the Cloudflare zone we already run. Cloudflare
issues and renews its certificate; a ~20-line Worker does the path- and query-preserving 301. At
INWX this is one CNAME plus two TXT records per host — **no MX, SPF, DKIM, DMARC or
`auth.hochfrequenz.de` record is touched.**

Cost **€0**: Cloudflare for SaaS is bundled with Free, Pro and Business plans and includes 100
custom hostnames. Four are needed.

Confirmed in Cloudflare's docs: the origin receives the **original** `Host` header (so Traefik could
do the redirect instead of a Worker), a `*/*` Worker route matches custom-hostname traffic, and the
zero-downtime switchover order is pre-validate → issue cert → move CNAME.

It is also the only option whose work survives a later zone move — the custom hostnames become
ordinary records and the Worker becomes the Traefik middleware.

**The two alternatives, for the record:** a single redirect App Service on Azure holding all four
`.de` names (~€13/mo on a B1, or free if the existing plan is reused; full control of the rule set,
which matters for `/mcp` where a `308` is needed so method and body survive — but it keeps an Azure
footprint alive exactly when the goal is to retire Azure), or a redirect inside the apps with no DNS
change at all (€0, ships in a week, client-side on the three SWAs so no SEO transfer).

## Do this first — it can collapse the whole decision

**Test whether deep links survive login.** Untested on either domain.

Everything that makes options 1 and 2 worth more than option 3 is path and query preservation. That
value rests entirely on a deep link surviving the auth round-trip. If it does not, the honest answer
is option 3 plus an announcement, and the real work is fixing deep-link restoration in the app
instead of building redirect infrastructure.

This is Phase 0 of the runbook, before any Cloudflare or DNS work.

## Then: the runbook's pre-cutover test

This proves the mechanism end-to-end **before** any DNS record changes, by resolving the `.de`
hostname to Cloudflare's IP locally:

```bash
CF_IP=$(dig +short @1.1.1.1 bedingungsbaum.hochfrequenz.app A | head -1)
curl -sS -o /dev/null -D - \
  --resolve "bedingungsbaum.hochfrequenz.de:443:$CF_IP" \
  'https://bedingungsbaum.hochfrequenz.de/bedingungsbaum/?formatversion=FV2504&x=1'
```

`bedingungsbaum` is the right first host because `/`, `/bedingungsbaum/` and a nonsense path all
return byte-identical responses (1801 bytes, same `<title>`) on both domains — a path-preserving
redirect cannot 404 there. `ebd` and `fristenkalender` are not catch-all, so a redirect there can
land on a 404 that the `.de` original did not produce.

## Still unverified in Cloudflare's behaviour

The runbook is deliberately written as a spike with named decision points because of these:

- Whether **Redirect Rules fire on custom hostnames** is undocumented. Measure it (runbook Phase 3a)
  before writing a Worker.
- Cloudflare's docs contradict themselves on whether a **hostname-specific Worker route** is
  accepted. If only `*/*` works, note that this puts the Worker in front of all four production
  `.app` apps in order to redirect one legacy hostname — the runbook says explicitly not to do that
  casually.
- The docs' "custom hostnames using another CDN are not compatible" note should be **proven on the
  first host**, not assumed either way.

## The two blockers that are not about redirects

These gate the actual cutover and are independent of the mechanism choice:

1. **The two platforms serve different data.** `.de` (Azure) was three and a half months ahead of
   `.app` (Compose) when measured on 2026-11-24 — data 19.11.2026 vs 06.08.2026. Cutting over would
   roll customer data _backwards_, silently, because the app looks healthy either way. The cause is
   structural: `v1.9.2` is not on `main`, it sits on a maintenance branch that still bakes the DB
   into the image and still has the Azure deploy jobs enabled, so database releases land there
   automatically while the Compose stacks stay pinned by digest. **Decide whether the `v1.9.x` line
   is frozen to security fixes only, and make the database flow one-way into the Compose stacks.**
2. **Ingress on the new platform is a Cloudflare Tunnel** (ADR-0004), and a tunnel can only publish
   hostnames in a zone in the same Cloudflare account. `hochfrequenz.app` is on Cloudflare,
   `hochfrequenz.de` is at INWX. That asymmetry is the whole reason this document exists.

## Pitfalls that have bitten or nearly bitten

- **Azure is not a safe fallback.** Prod runs the self-building image that decrypts an 84 MB archive
  into 1.17 GB and runs a full Angular build at startup. Azure stage returned 503 on every path on
  2026-11-23 for exactly that reason. That is a live risk independent of this migration.
- **One box carries everything on `.app`** — a single Hetzner CX22 (2 vCPU, 4 GB, 40 GB disk) shared
  with Authentik, Traefik, umami and monitoring. Not capacity-tested for all production traffic, and
  each `ahb-tabellen` tier wants a 1.17 GB database volume on that 40 GB disk.
- **The cross-app footer-link PRs are merged but dormant.** Every repo's footer already points at
  `*.hochfrequenz.app` in source; they take effect on each app's next deploy. An unrelated redeploy
  of `AHahnB`, `ebd` or `fristenkalender` will silently swing its footer to `.app` before anyone
  intends it.
- **Stage is not a TLD swap** — the label moves:
  `ahb-tabellen.stage.hochfrequenz.de` → `ahb-tabellen-stage.hochfrequenz.app`. Any redirect map
  must handle it explicitly rather than by string substitution.
- **`.app` is HSTS-preloaded.** Browsers refuse plain HTTP to it outright. Grep repos, docs and
  partner integrations for hardcoded `http://` before cutover.
- **SEO**: prod has `allowSearchIndexing: true`. Use `301`, not `302`, and file a change of address
  in Google Search Console. Canonical tags derive from `APP_BASE_URL`, so they follow automatically.
- **Rollback**: keep Azure able to serve and leave the Pulumi config — including
  `db_7z_archive_password` — in place until the Compose stacks have carried production traffic. The
  Entra registrations live in that same stack (#1095), so an early `infra/` teardown is not just a
  lost rollback but a loss of login.
- **`scripts/check-stacks.sh`** enforces stack invariants in CI (ADR-0019); any new or changed
  Traefik router has to satisfy it.

## Known unknowns

- **Whether deep links survive login** — the gate above. Untested.
- **Entra breakage is unconfirmed.** A `login.microsoftonline.com/authorize` probe has no
  discriminating power — it accepted a deliberately bogus redirect URI just as readily as a real
  one. This needs a click-through in a browser. (The Auth0 equivalents _are_ probeable; the closing
  comment on Hochfrequenz/ahb-tabellen#770 records the signals that work and the PKCE trap that
  makes a passing result look like a failure.)
- **How `v1.9.2-rc00` reached Azure stage.** Its pipeline run is recorded as failed, yet stage
  serves that version. Worth understanding before relying on the Azure deploy path for a rollback.

## Parked: the MCP dual-audience change

Not part of this thread, deliberately set aside on 2026-12-07.

Branch `feat/mcp-dual-audience`, commit `a668661d`, **local only, never pushed.** Five files, +262
/ −22: `src/server/mcp/auth.ts` plus its three spec files and `.example.env`. It makes each MCP auth
provider accept a _list_ of token audiences instead of one, because an OAuth audience is a resource
identifier rather than a URL a client follows — so **no HTTP redirect can move a client off the old
audience.** The old and new audiences have to be accepted simultaneously while clients migrate.

Verified on `main`'s own dependency set: typecheck, eslint, prettier and 60 suites / 528 tests all
pass. It is ready to push and open a PR whenever this thread resumes. It is on `ahb-tabellen`'s
critical path for cutover but nothing else depends on it right now.
