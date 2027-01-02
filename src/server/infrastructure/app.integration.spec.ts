/**
 * @jest-environment node
 *
 * The real application wiring from `createApp` (what `server.ts` runs): middleware order, the
 * `/api` mount with the real router, and the public probes. Only the edges are replaced — the
 * database module and the controllers behind the routes this test calls — so no database is
 * needed. Tokens are HS256-signed with a shared secret (as in api-auth.integration.spec.ts).
 */
import crypto from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { auth } from 'express-oauth2-jwt-bearer';
import { createApp } from './app';
import { requireApiAuth } from './api-auth';
import type { McpServices } from '../mcp/services';

jest.mock('./database');

// Stand-ins for the controllers behind the routes called here; the router itself is the real one.

jest.mock('../controller/formate', () => ({
  __esModule: true,
  default: class {
    list(_req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'formate' });
      return Promise.resolve();
    }
  },
}));
jest.mock('../controller/datenstand', () => ({
  __esModule: true,
  default: class {
    get(_req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'datenstand' });
      return Promise.resolve();
    }
  },
}));
jest.mock('../controller/health', () => ({
  __esModule: true,
  default: class {
    check(_req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'health' });
      return Promise.resolve();
    }
  },
}));

jest.mock('../controller/bedingungUsage', () => ({
  __esModule: true,
  default: class {
    get(req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'bedingung-usage', params: req.params, query: req.query });
      return Promise.resolve();
    }
  },
}));

jest.mock('../controller/search', () => ({
  __esModule: true,
  default: class {
    query(_req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'query' });
      return Promise.resolve();
    }
    export(_req: ExpressRequest, res: ExpressResponse): Promise<void> {
      res.json({ route: 'export' });
      return Promise.resolve();
    }
  },
}));

const SECRET = 'test-shared-secret';
const ISSUER = 'https://issuer-a.example.com/';
const AUDIENCE = 'https://host/mcp';
const ORIGIN = 'https://ahb-tabellen-stage.hochfrequenz.app';

function sign(payload: Record<string, unknown>): string {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${data}.${crypto.createHmac('sha256', SECRET).update(data).digest('base64url')}`;
}

function validToken(): string {
  const now = Math.floor(Date.now() / 1000);
  return sign({ iss: ISSUER, aud: AUDIENCE, sub: 'user-1', iat: now, exp: now + 3600 });
}

describe('createApp wiring', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(done => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const env = { MCP_AUTH0_ISSUER_BASE_URL: ISSUER, MCP_AUTH0_AUDIENCE: AUDIENCE };
    const validators = new Map([
      [
        ISSUER,
        auth({ issuer: ISSUER, audience: AUDIENCE, secret: SECRET, tokenSigningAlg: 'HS256' }),
      ],
    ]);
    const app = createApp({
      configScript: 'window.__APP_CONFIG__ = {};\n',
      distFolder: '/nonexistent',
      isDatabaseReady: () => true,
      apiAuth: requireApiAuth(env, validators),
      mcp: { authConfig: null, services: {} as McpServices },
    });
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      done();
    });
  });

  afterAll(done => {
    jest.restoreAllMocks();
    server.close(() => done());
  });

  it('runs the guard before the router: /api/formate without a token is 401', async () => {
    const res = await fetch(`${baseUrl}/api/formate`);
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/^Bearer /);
  });

  it('serves /api/formate with a valid token', async () => {
    const res = await fetch(`${baseUrl}/api/formate`, {
      headers: { authorization: `Bearer ${validToken()}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ route: 'formate' });
  });

  it('requires a token for /api/bedingung-usage and routes it with a valid one', async () => {
    const path = '/api/bedingung-usage/FV2610/UTILMDS/931?page=2';
    expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { authorization: `Bearer ${validToken()}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      route: 'bedingung-usage',
      params: { formatVersion: 'FV2610', format: 'UTILMDS', key: '931' },
      query: { page: '2' },
    });
  });

  it.each(['/API/formate', '/Api/Formate', '/API/DATENSTAND', '/api/HEALTH'])(
    'does not let the casing %s bypass the guard',
    async path => {
      expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
    }
  );

  it.each(['/api/health/', '/api/datenstand/', '/api/%64atenstand', '/api/%68ealth'])(
    'does not treat %s as a public path',
    async path => {
      expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
    }
  );

  it.each([
    ['/api/search/query', 'query'],
    ['/api/search/export', 'export'],
  ])('requires a token for %s and routes it with a valid one', async (path, route) => {
    expect((await fetch(`${baseUrl}${path}`, { method: 'POST' })).status).toBe(401);

    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${validToken()}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ route });
  });

  it('requires a token for HEAD /api/formate', async () => {
    expect((await fetch(`${baseUrl}/api/formate`, { method: 'HEAD' })).status).toBe(401);
  });

  it.each([
    ['/api/datenstand', 'datenstand'],
    ['/api/health', 'health'],
  ])('keeps %s public', async (path, route) => {
    const res = await fetch(`${baseUrl}${path}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ route });
  });

  it.each(['/health', '/readiness', '/version', '/config.js'])('keeps %s public', async path => {
    expect((await fetch(`${baseUrl}${path}`)).status).toBe(200);
  });

  it('answers a CORS preflight for /api without a token', async () => {
    const res = await fetch(`${baseUrl}/api/formate`, {
      method: 'OPTIONS',
      headers: {
        origin: ORIGIN,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(res.headers.get('access-control-allow-headers')).toMatch(/Authorization/);
  });

  it('still requires a token for the actual cross-origin request', async () => {
    const res = await fetch(`${baseUrl}/api/formate`, { headers: { origin: ORIGIN } });
    expect(res.status).toBe(401);
    // the SPA of another origin needs the two counts of the search export
    expect(res.headers.get('access-control-expose-headers')).toBe('X-Total-Count,X-Exported-Count');
  });
});

describe('createApp auth configuration', () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  it('parses the MCP_* configuration once for /api and /mcp, so its warnings appear once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env = {
      ...saved,
      MCP_AUTH0_ISSUER_BASE_URL: ISSUER,
      MCP_AUTH0_AUDIENCE: AUDIENCE,
      // Not one of the Auth0 audiences: loadMcpAuthConfig warns about it.
      MCP_RESOURCE: 'https://elsewhere.example/mcp',
    };
    createApp({
      configScript: '',
      distFolder: '/nonexistent',
      isDatabaseReady: () => true,
      mcp: { services: {} as McpServices },
    });
    const resourceWarnings = warn.mock.calls.filter(([message]) =>
      String(message).includes('MCP_RESOURCE')
    );
    expect(resourceWarnings).toHaveLength(1);
  });

  it('still refuses to start without a provider and without the opt-out', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env = { ...saved };
    for (const key of Object.keys(process.env).filter(k => /^(MCP_|API_AUTH_DISABLED)/.test(k))) {
      delete process.env[key];
    }
    expect(() =>
      createApp({ configScript: '', distFolder: '/nonexistent', isDatabaseReady: () => true })
    ).toThrow(/API_AUTH_DISABLED/);
  });
});

describe('createApp SPA fallback', () => {
  let server: Server;
  let baseUrl: string;
  let distFolder: string;

  beforeAll(done => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    distFolder = mkdtempSync(join(tmpdir(), 'ahb-dist-'));
    writeFileSync(join(distFolder, 'index.html'), '<app-root></app-root>');
    const app = createApp({
      configScript: 'window.__APP_CONFIG__ = {};\n',
      distFolder,
      isDatabaseReady: () => true,
      apiAuth: (_req, _res, next) => next(),
      mcp: { authConfig: null, services: {} as McpServices },
    });
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      done();
    });
  });

  afterAll(done => {
    jest.restoreAllMocks();
    server.close(() => {
      rmSync(distFolder, { recursive: true, force: true });
      done();
    });
  });

  it('serves the SPA for a direct call of the opt-out page /reichweitenmessung', async () => {
    const res = await fetch(`${baseUrl}/reichweitenmessung`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<app-root>');
  });
});
