/**
 * @jest-environment node
 */
import type { NextFunction, Request, Response } from 'express';
import { requireApiAuth, warnOnSpaTokenMismatch } from './api-auth';
import { loadMcpAuthConfig } from '../mcp/auth';

const AUTH0 = {
  MCP_AUTH0_ISSUER_BASE_URL: 'https://issuer.example.com/',
  MCP_AUTH0_AUDIENCE: 'https://host/mcp',
};

function run(guard: ReturnType<typeof requireApiAuth>, path = '/ahb/FV2510/55001') {
  const res = {
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  } as unknown as Response;
  const next = jest.fn() as unknown as NextFunction;
  guard({ headers: {}, path } as Request, res, next);
  return { res, next };
}

describe('requireApiAuth', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('lets requests through, with a warning, when explicitly disabled and no provider is set', () => {
    const { next } = run(requireApiAuth({ API_AUTH_DISABLED: 'true' }));
    expect(next).toHaveBeenCalledWith();
    expect(console.warn).toHaveBeenCalled();
  });

  it.each([
    {},
    { ENVIRONMENT: 'docker' },
    { ENVIRONMENT: 'production' },
    { API_AUTH_DISABLED: 'false' },
    { API_AUTH_DISABLED: '1' },
  ])('refuses to start without a provider and without the explicit opt-out: %j', env => {
    expect(() => requireApiAuth(env)).toThrow(/API_AUTH_DISABLED/);
  });

  it('enforces auth as soon as a provider is configured, even if the opt-out is set', () => {
    const { res, next } = run(requireApiAuth({ ...AUTH0, API_AUTH_DISABLED: 'true' }));
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it.each(['/health', '/datenstand'])('keeps %s public when auth is enforced', path => {
    const { next } = run(requireApiAuth(AUTH0), path);
    expect(next).toHaveBeenCalledWith();
  });

  it.each(['/health/x', '/datenstand/', '/formate', '/'])('does not make %s public', path => {
    const { res, next } = run(requireApiAuth(AUTH0), path);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('propagates a partially configured provider as a startup error', () => {
    expect(() => requireApiAuth({ MCP_AUTH0_AUDIENCE: 'https://host/mcp' })).toThrow(
      /partially configured/
    );
  });
});

describe('warnOnSpaTokenMismatch', () => {
  const ENTRA = {
    MCP_ENTRA_TENANT_ID: 'tenant',
    MCP_ENTRA_AUDIENCE: '11111111-2222-3333-4444-555555555555',
  };
  const BOTH = { ...AUTH0, ...ENTRA };

  let warn: jest.SpyInstance;
  beforeEach(() => (warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)));
  afterEach(() => jest.restoreAllMocks());

  function check(env: NodeJS.ProcessEnv): void {
    const config = loadMcpAuthConfig(env);
    if (!config) throw new Error('test env has no provider');
    warn.mockClear(); // ignore warnings from loading the MCP config itself
    warnOnSpaTokenMismatch(env, config);
  }

  it('is silent when neither SPA value is set', () => {
    check(BOTH);
    expect(warn).not.toHaveBeenCalled();
  });

  it('is silent when APP_AUTH0_AUDIENCE is the accepted audience', () => {
    check({ ...AUTH0, APP_AUTH0_AUDIENCE: 'https://host/mcp' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('accepts APP_AUTH0_AUDIENCE as one entry of a comma-separated MCP_AUTH0_AUDIENCE', () => {
    check({
      ...AUTH0,
      MCP_AUTH0_AUDIENCE: 'https://old/mcp, https://host/mcp',
      MCP_RESOURCE: 'https://host/mcp',
      APP_AUTH0_AUDIENCE: 'https://host/mcp',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    'https://host/mcp/', // trailing slash
    'https://other/mcp',
    'https://old/mcp, https://host/mcp', // the whole list instead of one entry
  ])('warns when APP_AUTH0_AUDIENCE is %j', audience => {
    check({ ...AUTH0, APP_AUTH0_AUDIENCE: audience });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/APP_AUTH0_AUDIENCE/);
  });

  it('warns when APP_AUTH0_AUDIENCE is set but no Auth0 provider is configured', () => {
    check({ ...ENTRA, MCP_RESOURCE: 'https://host/mcp', APP_AUTH0_AUDIENCE: 'https://host/mcp' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/not set/);
  });

  it.each([
    ['GUID audience', ENTRA.MCP_ENTRA_AUDIENCE],
    ['one entry of a list', `00000000-0000-0000-0000-000000000000, ${ENTRA.MCP_ENTRA_AUDIENCE}`],
  ])('is silent when APP_ENTRA_API_SCOPE names the accepted Entra audience (%s)', (_, aud) => {
    check({
      ...BOTH,
      MCP_ENTRA_AUDIENCE: aud,
      MCP_RESOURCE: 'https://host/mcp',
      APP_ENTRA_API_SCOPE: `api://${ENTRA.MCP_ENTRA_AUDIENCE}/access_as_user`,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns about an api:// MCP_ENTRA_AUDIENCE entry, which no v2 token matches', () => {
    check({
      ...BOTH,
      MCP_ENTRA_AUDIENCE: `api://${ENTRA.MCP_ENTRA_AUDIENCE}`,
      APP_ENTRA_API_SCOPE: `api://${ENTRA.MCP_ENTRA_AUDIENCE}/access_as_user`,
    });
    // One warning for the api:// entry, one because the scope's client id is not accepted.
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0][0]).toMatch(/MCP_ENTRA_AUDIENCE entry "api:\/\//);
    expect(warn.mock.calls[1][0]).toMatch(/APP_ENTRA_API_SCOPE/);
  });

  it('warns about an api:// MCP_ENTRA_AUDIENCE entry even without APP_ENTRA_API_SCOPE', () => {
    check({ ...BOTH, MCP_ENTRA_AUDIENCE: `api://${ENTRA.MCP_ENTRA_AUDIENCE}` });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/Application ID URI/);
  });

  it('warns when APP_ENTRA_API_SCOPE names a different Entra app', () => {
    check({
      ...BOTH,
      APP_ENTRA_API_SCOPE: 'api://99999999-0000-0000-0000-000000000000/access_as_user',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/APP_ENTRA_API_SCOPE/);
  });

  it('warns when APP_ENTRA_API_SCOPE is set but no Entra provider is configured', () => {
    check({ ...AUTH0, APP_ENTRA_API_SCOPE: `api://${ENTRA.MCP_ENTRA_AUDIENCE}/access_as_user` });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/not set/);
  });

  it('runs as part of requireApiAuth, without failing startup', () => {
    expect(() =>
      requireApiAuth({ ...AUTH0, APP_AUTH0_AUDIENCE: 'https://typo/mcp' })
    ).not.toThrow();
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/APP_AUTH0_AUDIENCE "https:\/\/typo\/mcp"/)
    );
  });
});
