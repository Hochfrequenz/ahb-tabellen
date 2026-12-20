import { buildRuntimeConfig, ENV_VARS, isMigViewEnabled, renderConfigScript } from './app-config';

describe('buildRuntimeConfig', () => {
  it('returns an empty config when nothing is set, so the bundle keeps its compiled values', () => {
    expect(buildRuntimeConfig({})).toEqual({});
  });

  it('ignores empty variables, which compose emits for an unfilled .env entry', () => {
    expect(buildRuntimeConfig({ APP_API_URL: '', APP_AUTH0_DOMAIN: '' })).toEqual({});
  });

  it('maps every APP_* variable onto its environment key', () => {
    const config = buildRuntimeConfig({
      APP_API_URL: 'https://ahb-tabellen.hochfrequenz.app',
      APP_BASE_URL: 'https://ahb-tabellen.hochfrequenz.app',
      APP_BEDINGUNGSBAUM_BASE_URL: 'https://bedingungsbaum.hochfrequenz.app',
      APP_EBD_BASE_URL: 'https://ebd.hochfrequenz.app',
      APP_FRISTENKALENDER_BASE_URL: 'https://fristenkalender.hochfrequenz.app',
      APP_MAKO_PROZESSE_BASE_URL: 'https://mako-prozesse.hochfrequenz.app',
      APP_AUTH0_DOMAIN: 'auth.hochfrequenz.de',
      APP_AUTH0_CLIENT_ID: 'client-id',
      APP_ENTRA_CLIENT_ID: 'entra-client-id',
      APP_ENTRA_AUTHORITY: 'https://login.microsoftonline.com/tenant',
      APP_ENTRA_SCOPES: 'openid, profile ,email',
      APP_ALLOW_SEARCH_INDEXING: 'false',
      APP_ENABLE_PRUEFI_COMPARISON: 'true',
      APP_ENABLE_MIG_VIEW: 'false',
      APP_UMAMI_WEBSITE_ID: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c',
    });

    expect(config).toEqual({
      apiUrl: 'https://ahb-tabellen.hochfrequenz.app',
      baseUrl: 'https://ahb-tabellen.hochfrequenz.app',
      bedingungsbaumBaseUrl: 'https://bedingungsbaum.hochfrequenz.app',
      ebdBaseUrl: 'https://ebd.hochfrequenz.app',
      fristenkalenderBaseUrl: 'https://fristenkalender.hochfrequenz.app',
      makoProzesseBaseUrl: 'https://mako-prozesse.hochfrequenz.app',
      auth0Domain: 'auth.hochfrequenz.de',
      auth0ClientId: 'client-id',
      entraClientId: 'entra-client-id',
      entraAuthority: 'https://login.microsoftonline.com/tenant',
      entraScopes: ['openid', 'profile', 'email'],
      allowSearchIndexing: false,
      enablePruefiComparison: true,
      enableMigView: false,
      umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c',
    });
  });

  it('leaves the Umami website id out when unset or empty, so no tracker is loaded', () => {
    expect(buildRuntimeConfig({ APP_UMAMI_WEBSITE_ID: '' })).toEqual({});
    expect(buildRuntimeConfig({ APP_UMAMI_WEBSITE_ID: '  ' })).toEqual({});
  });

  it('leaves a Umami website id that is not a UUID out and warns once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(buildRuntimeConfig({ APP_UMAMI_WEBSITE_ID: 'TODO' })).toEqual({});
      expect(buildRuntimeConfig({ APP_UMAMI_WEBSITE_ID: 'site-id' })).toEqual({});
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('APP_UMAMI_WEBSITE_ID');
    } finally {
      warn.mockRestore();
    }
  });

  it('maps the API token audience and scope', () => {
    expect(
      buildRuntimeConfig({
        APP_AUTH0_AUDIENCE: 'https://host/mcp',
        APP_ENTRA_API_SCOPE: 'api://abc/access_as_user',
      })
    ).toEqual({ auth0Audience: 'https://host/mcp', entraApiScope: 'api://abc/access_as_user' });
  });

  it('trims values, so the SPA gets what the startup checks compare', () => {
    expect(
      buildRuntimeConfig({
        APP_AUTH0_AUDIENCE: ' https://host/mcp \t',
        APP_ENTRA_API_SCOPE: 'api://abc/access_as_user ',
        APP_ALLOW_SEARCH_INDEXING: ' true ',
      })
    ).toEqual({
      auth0Audience: 'https://host/mcp',
      entraApiScope: 'api://abc/access_as_user',
      allowSearchIndexing: true,
    });
  });

  it('treats a whitespace-only value as unset', () => {
    expect(buildRuntimeConfig({ APP_AUTH0_AUDIENCE: '   ', APP_API_URL: ' ' })).toEqual({});
  });

  it('leaves the API token audience and scope out when empty', () => {
    expect(buildRuntimeConfig({ APP_AUTH0_AUDIENCE: '', APP_ENTRA_API_SCOPE: '' })).toEqual({});
  });

  it('rejects a boolean that is neither "true" nor "false" instead of silently reading it as false', () => {
    expect(() => buildRuntimeConfig({ APP_ALLOW_SEARCH_INDEXING: 'yes' })).toThrow(
      /APP_ALLOW_SEARCH_INDEXING must be "true" or "false"/
    );
  });

  it('exposes no variable at all for isProduction, which gates the dummy-user login', () => {
    // Asserting on ENV_VARS rather than on a call: any variable name here becomes settable by a
    // deployment, so the guarantee is that the map has no entry for it in the first place.
    expect(Object.keys(ENV_VARS)).not.toContain('isProduction');
    expect(Object.values(ENV_VARS)).not.toContain('APP_IS_PRODUCTION');
  });

  it('treats a list of only separators as unset rather than as an empty list', () => {
    // `[]` would override the compiled scopes with none and MSAL would sign in asking for nothing.
    expect(buildRuntimeConfig({ APP_ENTRA_SCOPES: ' , , ' })).toEqual({});
  });
});

describe('renderConfigScript', () => {
  it('assigns the config to the global the bundle reads', () => {
    expect(renderConfigScript({ auth0ClientId: 'abc' })).toBe(
      'window.__APP_CONFIG__ = {"auth0ClientId":"abc"};\n'
    );
  });

  it('escapes "<" so the script stays safe if it is ever inlined into HTML', () => {
    expect(renderConfigScript({ apiUrl: '</script><img src=x>' })).not.toContain('</script>');
  });
});

describe('isMigViewEnabled', () => {
  it('follows APP_ENABLE_MIG_VIEW', () => {
    expect(isMigViewEnabled({ APP_ENABLE_MIG_VIEW: 'true', NODE_ENV: 'production' })).toBe(true);
    expect(isMigViewEnabled({ APP_ENABLE_MIG_VIEW: 'false' })).toBe(false);
  });

  it('is off in the production image when unset, like the compiled production bundle', () => {
    expect(isMigViewEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(isMigViewEnabled({ NODE_ENV: 'production', APP_ENABLE_MIG_VIEW: '' })).toBe(false);
  });

  it('is on for local development when unset, like the development bundle', () => {
    expect(isMigViewEnabled({})).toBe(true);
  });
});
