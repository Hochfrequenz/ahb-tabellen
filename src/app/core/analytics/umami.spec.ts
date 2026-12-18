import {
  configuredUmamiWebsiteId,
  isUmamiOptedOut,
  loadUmami,
  resetUmamiBeforeSendState,
  sanitizeReferrer,
  sanitizeTrackedUrl,
  setUmamiOptedOut,
  UMAMI_DISABLED_KEY,
  UMAMI_SCRIPT_URL,
  umamiBeforeSend,
  UmamiPayload,
} from './umami';

const SITE_ID = '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c';

function trackerScripts(): HTMLScriptElement[] {
  return Array.from(
    document.querySelectorAll<HTMLScriptElement>(`script[src="${UMAMI_SCRIPT_URL}"]`)
  );
}

describe('umamiBeforeSend', () => {
  /** One event, with the pageview dedupe reset first so earlier calls do not interfere. */
  function send(payload: UmamiPayload): UmamiPayload {
    resetUmamiBeforeSendState();
    const result = umamiBeforeSend('event', payload);
    if (result === null) throw new Error('event unexpectedly cancelled');
    return result;
  }

  it('removes screen resolution and language', () => {
    const result = send({ url: '/', screen: '1920x1080', language: 'de-DE', title: 'AHB' });

    expect(result).not.toHaveProperty('screen');
    expect(result).not.toHaveProperty('language');
    expect(result['title']).toBe('AHB');
  });

  it('returns the cleaned payload itself for a first pageview', () => {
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
    // `de` followed by 31 letters once matched the Zählpunkt pattern after normalization.
    expect(
      send({
        url: `/search?query=${encodeURIComponent('der Marktlokation zuordnen und abrechnen')}`,
      }).url
    ).toBe('/search?query=der+Marktlokation+zuordnen+und+abrechnen');
    expect(send({ url: '/bedingung/FV2504/UTILMDS/931?pruefi=55001' }).url).toBe(
      '/bedingung/FV2504/UTILMDS/931?pruefi=55001'
    );
  });

  it('keeps every MIG version shape the MIG data uses', () => {
    for (const version of ['S2.1', 'G1.0a', 'S1.1a', '2.4c', '1.1', '2.1i', '3.2']) {
      expect(send({ url: `/mig/FV2504/UTILMD?version=${version}` }).url).toBe(
        `/mig/FV2504/UTILMD?version=${version}`
      );
    }
  });

  it.each([
    ['fv-old', 'FV25', '/compare/55001'],
    ['fv-old', 'fv2504', '/compare/55001'],
    ['fv-new', 'Max Mustermann', '/compare/55001'],
    ['fv-new', 'FV25041', '/compare/55001'],
    ['format-version', 'current', '/compare-pruefis/55001/55002'],
    ['format-version', 'FV2504x', '/compare-pruefis/55001/55002'],
    ['version', 'Mustermann', '/mig/FV2504/UTILMD'],
    ['version', 'S2.1.3', '/mig/FV2504/UTILMD'],
    ['version', 'SX2.1', '/mig/FV2504/UTILMD'],
    ['pruefi', '5500', '/bedingung/FV2504/UTILMDS/931'],
    ['pruefi', 'abc', '/bedingung/FV2504/UTILMDS/931'],
    ['pruefi', '550011', '/bedingung/FV2504/UTILMDS/931'],
  ])('drops %s=%s, which fails the value rule', (param, value, path) => {
    expect(send({ url: `${path}?${param}=${encodeURIComponent(value)}` }).url).toBe(path);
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
    ['a MaLo-ID with commas', '512,386,967,81'],
    ['a MaLo-ID with colons', '512:3869:6781'],
    ['a MaLo-ID with en dashes', '512\u2013386\u2013967\u201381'],
    ['a MaLo-ID with a zero-width space', '512\u200b38696781'],
    [
      'a MaLo-ID in fullwidth digits',
      '\uff15\uff11\uff12\uff13\uff18\uff16\uff19\uff16\uff17\uff18\uff11',
    ],
    ['an e-mail address with a fullwidth @', 'max\uff20example.com'],
    ['a phone number with brackets', '(0151) 2345-678'],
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

  it('reduces a referrer from another site to its origin', () => {
    const result = send({
      url: '/ahb',
      referrer: 'https://auth.hochfrequenz.de/authorize?client_id=x&state=y#frag',
    });
    expect(result.referrer).toBe('https://auth.hochfrequenz.de');
  });

  it('cleans a referrer from this app like the url', () => {
    const own = `${window.location.origin}/search?query=SG4&code=abc#x`;
    expect(send({ url: '/ahb', referrer: own }).referrer).toBe(
      `${window.location.origin}/search?query=SG4`
    );
    expect(send({ url: '/ahb', referrer: '/mig/FV2504/UTILMD?node=a' }).referrer).toBe(
      '/mig/FV2504/UTILMD'
    );
  });

  it('leaves an empty or missing referrer alone', () => {
    expect(send({ url: '/', referrer: '' }).referrer).toBe('');
    expect(send({ url: '/' })).not.toHaveProperty('referrer');
  });

  it('never throws, even for a payload whose url getter throws', () => {
    const payload = {
      screen: '1920x1080',
      get url(): string {
        throw new Error('boom');
      },
    } as UmamiPayload;
    let result: UmamiPayload | null | undefined;
    expect(() => (result = umamiBeforeSend('event', payload))).not.toThrow();
    expect(result).toBeNull();
  });

  it('cancels the event rather than send screen or language it cannot remove', () => {
    const payload = Object.freeze({ url: '/', screen: '1920x1080' }) as UmamiPayload;
    expect(() => umamiBeforeSend('event', payload)).not.toThrow();
    expect(umamiBeforeSend('event', payload)).toBeNull();
  });
});

describe('umamiBeforeSend pageview dedupe', () => {
  beforeEach(() => resetUmamiBeforeSendState());

  it('drops a pageview whose cleaned url equals the last one', () => {
    expect(umamiBeforeSend('event', { url: '/mig/FV2504/UTILMD?node=a' })).not.toBeNull();
    expect(umamiBeforeSend('event', { url: '/mig/FV2504/UTILMD?node=b' })).toBeNull();
  });

  it('sends a pageview again once another url came in between', () => {
    expect(umamiBeforeSend('event', { url: '/ahb' })).not.toBeNull();
    expect(umamiBeforeSend('event', { url: '/search' })).not.toBeNull();
    expect(umamiBeforeSend('event', { url: '/ahb' })).not.toBeNull();
  });

  it('never drops a named event with the same url', () => {
    expect(umamiBeforeSend('event', { url: '/ahb' })).not.toBeNull();
    expect(umamiBeforeSend('event', { url: '/ahb', name: 'download' })).not.toBeNull();
    expect(umamiBeforeSend('event', { url: '/ahb', name: 'download' })).not.toBeNull();
  });
});

describe('sanitizeReferrer', () => {
  const origin = 'https://ahb-tabellen.hochfrequenz.app';

  it('leaves an empty referrer empty', () => {
    expect(sanitizeReferrer('', origin)).toBe('');
  });

  it('cleans a relative or same-origin referrer like the url', () => {
    expect(sanitizeReferrer('/search?query=SG4&code=x', origin)).toBe('/search?query=SG4');
    expect(sanitizeReferrer(`${origin}/ahb/FV2504/55001?state=y#top`, origin)).toBe(
      `${origin}/ahb/FV2504/55001`
    );
  });

  it('keeps only the origin of a foreign referrer with personal data in the path', () => {
    expect(sanitizeReferrer('https://mail.example.com/u/max.mustermann/inbox/123', origin)).toBe(
      'https://mail.example.com'
    );
  });

  it('keeps only the origin of a foreign referrer with an allowlisted query', () => {
    expect(sanitizeReferrer('https://other.example/search?query=Max+Mustermann', origin)).toBe(
      'https://other.example'
    );
    expect(sanitizeReferrer('//other.example/u/max?query=SG4', origin)).toBe(
      'https://other.example'
    );
  });

  it('empties a referrer without a real origin or one that cannot be parsed', () => {
    expect(sanitizeReferrer('data:text/plain,max@example.com', origin)).toBe('');
    expect(sanitizeReferrer('http://[::1', origin)).toBe('');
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

  it.each(['  ', 'site-id', 'TODO', `${SITE_ID}x`])(
    'adds no script for the id "%s", which is not a UUID',
    id => {
      window.__APP_CONFIG__ = { umamiWebsiteId: id };
      expect(loadUmami()).toBeNull();
      expect(trackerScripts()).toHaveLength(0);
      expect(window.umamiBeforeSend).toBeUndefined();
    }
  );

  it('accepts a UUID with surrounding whitespace and in upper case', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: ` ${SITE_ID.toUpperCase()} ` };
    expect(configuredUmamiWebsiteId()).toBe(SITE_ID.toUpperCase());
  });

  it('defines the hook before it adds the tracker', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: SITE_ID };
    let hookWhenAppended: unknown = 'not appended';
    const spy = jest.spyOn(document.head, 'appendChild').mockImplementation(node => {
      hookWhenAppended = window.umamiBeforeSend;
      return node;
    });
    try {
      loadUmami();
    } finally {
      spy.mockRestore();
    }
    expect(hookWhenAppended).toBe(umamiBeforeSend);
  });

  it('adds the tracker with the agreed attributes', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: SITE_ID };

    loadUmami();

    const scripts = trackerScripts();
    expect(scripts).toHaveLength(1);
    const script = scripts[0];
    expect(script.defer).toBe(true);
    expect(script.getAttribute('data-website-id')).toBe(SITE_ID);
    expect(script.getAttribute('data-before-send')).toBe('umamiBeforeSend');
    expect(script.getAttribute('data-do-not-track')).toBe('true');
    expect(script.getAttribute('data-exclude-hash')).toBe('true');
    expect(script.hasAttribute('data-exclude-search')).toBe(false);
    expect(script.hasAttribute('data-host-url')).toBe(false);
    expect(window.umamiBeforeSend).toBe(umamiBeforeSend);
  });

  it('adds the tracker only once', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: SITE_ID };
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
