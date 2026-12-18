import {
  isUmamiOptedOut,
  loadUmami,
  sanitizeTrackedUrl,
  setUmamiOptedOut,
  UMAMI_DISABLED_KEY,
  UMAMI_SCRIPT_URL,
  umamiBeforeSend,
  UmamiPayload,
} from './umami';

function trackerScripts(): HTMLScriptElement[] {
  return Array.from(
    document.querySelectorAll<HTMLScriptElement>(`script[src="${UMAMI_SCRIPT_URL}"]`)
  );
}

describe('umamiBeforeSend', () => {
  function send(payload: UmamiPayload): UmamiPayload {
    return umamiBeforeSend('event', payload);
  }

  it('removes screen resolution and language', () => {
    const result = send({ url: '/', screen: '1920x1080', language: 'de-DE', title: 'AHB' });

    expect(result).not.toHaveProperty('screen');
    expect(result).not.toHaveProperty('language');
    expect(result['title']).toBe('AHB');
  });

  it('returns the payload rather than null, so no event is cancelled', () => {
    const payload: UmamiPayload = { url: '/ahb' };
    expect(send(payload)).toBe(payload);
  });

  it('keeps allowlisted query parameters', () => {
    expect(send({ url: '/compare/55001?fv-old=FV2410&fv-new=FV2504' }).url).toBe(
      '/compare/55001?fv-old=FV2410&fv-new=FV2504'
    );
    expect(send({ url: '/compare-pruefis/55001/55002?format-version=FV2504' }).url).toBe(
      '/compare-pruefis/55001/55002?format-version=FV2504'
    );
    expect(send({ url: '/mig/FV2504/UTILMD?version=S2.1' }).url).toBe(
      '/mig/FV2504/UTILMD?version=S2.1'
    );
    expect(send({ url: '/search?query=Zählpunkt' }).url).toBe('/search?query=Z%C3%A4hlpunkt');
  });

  it('drops parameters that are not allowlisted', () => {
    expect(send({ url: '/mig/FV2504/UTILMD?version=S2.1&node=SG4%2FIDE&foo=bar' }).url).toBe(
      '/mig/FV2504/UTILMD?version=S2.1'
    );
    expect(send({ url: '/?target=%2Fahb%2FFV2504%2F55001' }).url).toBe('/');
  });

  it.each(['code', 'state', 'error', 'error_description', 'iss', 'session_state'])(
    'never keeps the OAuth parameter %s',
    param => {
      expect(send({ url: `/?${param}=secret&query=Messlokation` }).url).toBe(
        '/?query=Messlokation'
      );
    }
  );

  it.each([
    ['an e-mail address', 'max.mustermann@example.com'],
    ['a MaLo-ID', '51238696781'],
    ['a MaLo-ID within a phrase', 'Lokation 51238696781 prüfen'],
    ['a Zählpunktbezeichnung', 'DE0001234567890123456789012345678'],
    ['a NeLo-ID', 'E1234567890'],
    ['a TR-ID', 'D1234567890'],
    ['a SR-ID', 'C1234567890'],
  ])('drops a kept parameter whose value is %s', (_, value) => {
    const url = `/search?query=${encodeURIComponent(value)}&fv-old=FV2504`;
    expect(send({ url }).url).toBe('/search?fv-old=FV2504');
  });

  it.each([
    ['a MaLo-ID glued to letters', 'malo51238696781'],
    ['a MaLo-ID with spaces', '512 386 967 81'],
    ['a MaLo-ID with dots', '512.3869.6781'],
    ['a MaLo-ID with hyphens and underscores', '512-386_967-81'],
    ['a MaLo-ID with slashes', '512/386/967/81'],
    ['a Zählpunktbezeichnung with spaces', 'DE 00012 34567 89012 34567 89012 345678'],
    ['a Zählpunktbezeichnung glued to letters', 'zpDE0001234567890123456789012345678x'],
    ['a NeLo-ID glued to letters', 'neloE1234567890'],
    ['a bare @', 'foo@bar'],
    ['ten digits in a row', '0123456789'],
    ['a long run of digits, split', '0151 2345 6789'],
    ['a double-encoded e-mail address', 'max%40example.com'],
    ['a double-encoded MaLo-ID', '%35%31%32%33%38%36%39%36%37%38%31'],
  ])('drops a kept parameter whose value is %s (bypass attempt)', (_, value) => {
    const url = `/search?query=${encodeURIComponent(value)}&fv-new=FV2504`;
    expect(send({ url }).url).toBe('/search?fv-new=FV2504');
  });

  it('keeps a search term with spaces and umlauts', () => {
    expect(send({ url: `/search?query=${encodeURIComponent('Zähler Wechsel')}` }).url).toBe(
      '/search?query=Z%C3%A4hler+Wechsel'
    );
  });

  it('keeps short numbers that are no identifier', () => {
    expect(send({ url: '/search?query=SG4%20Segment%2012' }).url).toBe(
      '/search?query=SG4+Segment+12'
    );
  });

  it('drops a kept value longer than 100 characters, keeps one of exactly 100', () => {
    expect(send({ url: `/search?query=${'a'.repeat(101)}` }).url).toBe('/search');
    expect(send({ url: `/search?query=${'a'.repeat(100)}` }).url).toBe(
      `/search?query=${'a'.repeat(100)}`
    );
  });

  it('keeps Prüfidentifikatoren and format versions, which match none of the patterns', () => {
    expect(send({ url: '/search?query=55001%20FV2504' }).url).toBe('/search?query=55001+FV2504');
  });

  it('removes the hash from relative and absolute URLs', () => {
    expect(send({ url: '/auth/msal-callback#code=abc&state=xyz' }).url).toBe('/auth/msal-callback');
    expect(send({ url: 'https://ahb-tabellen.hochfrequenz.app/ahb#top' }).url).toBe(
      'https://ahb-tabellen.hochfrequenz.app/ahb'
    );
  });

  it('keeps an absolute URL absolute', () => {
    expect(
      send({ url: 'https://ahb-tabellen.hochfrequenz.app/?code=abc&state=xyz&query=SG4' }).url
    ).toBe('https://ahb-tabellen.hochfrequenz.app/?query=SG4');
  });

  it('cleans the referrer the same way', () => {
    const result = send({
      url: '/ahb',
      referrer: 'https://auth.hochfrequenz.de/authorize?client_id=x&state=y#frag',
    });
    expect(result.referrer).toBe('https://auth.hochfrequenz.de/authorize');
  });

  it('leaves an empty or missing referrer alone', () => {
    expect(send({ url: '/', referrer: '' }).referrer).toBe('');
    expect(send({ url: '/' })).not.toHaveProperty('referrer');
  });
});

describe('sanitizeTrackedUrl', () => {
  it('leaves a URL without query or hash unchanged', () => {
    expect(sanitizeTrackedUrl('/ahb/FV2504/55001')).toBe('/ahb/FV2504/55001');
  });

  it('falls back to stripping query and hash when the URL cannot be parsed', () => {
    const spy = jest.spyOn(globalThis, 'URL').mockImplementation(() => {
      throw new TypeError('Invalid URL');
    });
    try {
      expect(sanitizeTrackedUrl('/search?query=SG4#x')).toBe('/search');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('loadUmami', () => {
  afterEach(() => {
    trackerScripts().forEach(script => script.remove());
    delete window.__APP_CONFIG__;
    delete window.umamiBeforeSend;
  });

  it('adds no script when the deployment configured no website id', () => {
    expect(loadUmami()).toBeNull();
    expect(trackerScripts()).toHaveLength(0);
    expect(window.umamiBeforeSend).toBeUndefined();
  });

  it('adds no script for an empty or whitespace-only id', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: '  ' };
    expect(loadUmami()).toBeNull();
    expect(trackerScripts()).toHaveLength(0);
  });

  it('adds the tracker with the agreed attributes and defines the hook first', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: 'site-id' };

    loadUmami();

    const scripts = trackerScripts();
    expect(scripts).toHaveLength(1);
    const script = scripts[0];
    expect(script.defer).toBe(true);
    expect(script.getAttribute('data-website-id')).toBe('site-id');
    expect(script.getAttribute('data-before-send')).toBe('umamiBeforeSend');
    expect(script.getAttribute('data-do-not-track')).toBe('true');
    expect(script.getAttribute('data-exclude-hash')).toBe('true');
    expect(script.hasAttribute('data-exclude-search')).toBe(false);
    expect(script.hasAttribute('data-host-url')).toBe(false);
    expect(window.umamiBeforeSend).toBe(umamiBeforeSend);
  });

  it('adds the tracker only once', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: 'site-id' };
    loadUmami();
    loadUmami();
    expect(trackerScripts()).toHaveLength(1);
  });
});

describe('opt-out', () => {
  afterEach(() => localStorage.removeItem(UMAMI_DISABLED_KEY));

  it('sets and removes the key the tracker reads', () => {
    expect(isUmamiOptedOut()).toBe(false);

    setUmamiOptedOut(true);
    expect(localStorage.getItem(UMAMI_DISABLED_KEY)).toBe('1');
    expect(isUmamiOptedOut()).toBe(true);

    setUmamiOptedOut(false);
    expect(localStorage.getItem(UMAMI_DISABLED_KEY)).toBeNull();
    expect(isUmamiOptedOut()).toBe(false);
  });

  it('degrades to "not opted out" without storage', () => {
    expect(isUmamiOptedOut(null)).toBe(false);
    expect(() => setUmamiOptedOut(true, null)).not.toThrow();
  });
});
