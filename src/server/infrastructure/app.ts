import express, { Express, RequestHandler } from 'express';
import { join } from 'path';
import cors from 'cors';
import router from './api.routes';
import { httpErrorHandler } from './errors';
import { requireApiAuth } from './api-auth';
import { mountMcp, MountMcpOptions } from '../mcp/http';
import { loadMcpAuthConfig } from '../mcp/auth';
import { CONFIG_SCRIPT_PATH } from './app-config';

export interface CreateAppOptions {
  /** Script served at `/config.js` (see `renderConfigScript`). */
  configScript: string;
  /** Folder of the built Angular bundle. */
  distFolder: string;
  /** Whether the database is open and queryable, for `/readiness`. */
  isDatabaseReady: () => boolean;
  /** Guard for `/api`. Defaults to `requireApiAuth()` from the environment; injectable for tests. */
  apiAuth?: RequestHandler;
  /** Passed through to `mountMcp`; injectable for tests. */
  mcp?: MountMcpOptions;
}

/**
 * Build the Express application: middleware and routes, in the order they must be registered.
 * Kept free of side effects (no database initialisation, no `listen`, no signal handlers — those
 * stay in `server.ts`) so tests can exercise the real wiring.
 */
export function createApp(options: CreateAppOptions): Express {
  // Parsed once and shared by the /api guard and /mcp, so its startup warnings (e.g. about
  // MCP_RESOURCE) are logged once. Skipped when tests inject both consumers.
  const authConfig =
    options.apiAuth && options.mcp?.authConfig !== undefined
      ? undefined
      : (loadMcpAuthConfig() ?? null);

  const server = express();
  server.use(express.json());
  server.use(
    cors({
      // The SPA does not need any of these: `apiUrl` defaults to the current origin, so its calls
      // are same-origin and never preflight. The list stays for a deployment that points
      // `APP_API_URL` at another host, and for the local dev servers. It only relaxes the browser's
      // same-origin policy: /api still requires a bearer token (see api-auth.ts), and preflight
      // requests are answered here, before that guard runs, as they never carry credentials.
      // Note stage is `ahb-tabellen-stage`, not `ahb-tabellen.stage` — the hostname was
      // restructured in the move off hochfrequenz.de, not merely moved to a new TLD.
      origin: [
        'http://localhost:3000',
        'http://localhost:4200',
        'http://localhost:4000',
        'https://ahb-tabellen.hochfrequenz.app',
        'https://ahb-tabellen-stage.hochfrequenz.app',
      ],
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: ['X-Total-Count', 'X-Exported-Count'],
    })
  );

  server.get('/version', (_, res) =>
    res.send({
      version: process.env['VERSION'] || 'unknown',
      buildDate: process.env['BUILD_DATE'] || 'unknown',
      commitHash: process.env['COMMIT_HASH'] || 'unknown',
      commitDate: process.env['COMMIT_DATE'] || 'unknown',
      buildBranch: process.env['BUILD_BRANCH'] || 'unknown',
      environment: process.env['ENVIRONMENT'] || 'unknown (local)',
      name: 'ahb-tabellen',
    })
  );
  // Liveness: the process is up and serving. Says nothing about the database.
  server.get('/health', (_, res) => res.send());
  // Readiness: the database is open and queryable, so this instance can actually serve the API.
  // This is what the image's HEALTHCHECK and the compose stacks probe.
  server.get('/readiness', (_, res) =>
    options.isDatabaseReady() ? res.send() : res.status(503).send({ status: 'database not ready' })
  );

  // Every /api route requires a valid Auth0 / Entra access token, except the few public paths
  // listed in api-auth.ts. The root probe routes above (/version, /health, /readiness) are
  // registered before this and stay open.
  server.use('/api', options.apiAuth ?? requireApiAuth(process.env, undefined, authConfig), router);

  // Mount the MCP server (Streamable HTTP) + its OAuth metadata. MUST be registered before
  // the static/catch-all routes below so /mcp and /.well-known are not shadowed by the SPA.
  mountMcp(server, { authConfig, ...options.mcp });

  // Apply error handler middleware
  server.use(httpErrorHandler);

  // Runtime configuration for the Angular bundle, which loads it from index.html before starting.
  // MUST be registered before the static handler below, whose `*file.*ext` pattern would otherwise
  // match this path and 404 it. Never cached: a configuration change must take effect on restart.
  server.get(CONFIG_SCRIPT_PATH, (_, res) =>
    res.type('application/javascript').set('Cache-Control', 'no-store').send(options.configScript)
  );

  // Serve static files from /browser
  server.get('*file.*ext', express.static(options.distFolder, { maxAge: '1y' }));

  // All regular routes serve angular
  server.get('{/*splat}', async (_, res) => res.sendFile(join(options.distFolder, 'index.html')));

  return server;
}
