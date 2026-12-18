import { createLinkBuilder } from './links';

describe('createLinkBuilder', () => {
  it('percent-encodes the Prüfidentifikator in the processes URL', () => {
    expect(createLinkBuilder({}).processesUrl('55 0/1&x')).toBe(
      'https://mako-prozesse.hochfrequenz.app/prozesse?pruefi=55%200%2F1%26x'
    );
  });

  it('keeps {expression} literal and encodes the rest in the Bedingungsbaum template', () => {
    expect(createLinkBuilder({}).bedingungsbaumTemplate('FV2610', 'UTILMDS')).toBe(
      'https://bedingungsbaum.hochfrequenz.app/tree/?format_version=FV2610&format=UTILMDS&expression={expression}'
    );
  });

  it('never moves the Bedingungsbaum host with the environment', () => {
    const env = { APP_BASE_URL: 'https://stage.example', APP_BEDINGUNGSBAUM_BASE_URL: 'https://x' };
    expect(createLinkBuilder(env).bedingungsbaumTemplate('FV2610', 'UTILMDS')).toMatch(
      /^https:\/\/bedingungsbaum\.hochfrequenz\.app\//
    );
  });

  it('encodes each part of the Bedingung page URL but leaves the {format} placeholder', () => {
    const b = createLinkBuilder({});
    expect(b.bedingungUrl('FV2610', 'UTILMDS', '2P')).toBe(
      'https://ahb-tabellen.hochfrequenz.app/bedingung/FV2610/UTILMDS/2P'
    );
    expect(b.bedingungUrl('FV2610', '{format}', 'a/b')).toBe(
      'https://ahb-tabellen.hochfrequenz.app/bedingung/FV2610/{format}/a%2Fb'
    );
  });
});
