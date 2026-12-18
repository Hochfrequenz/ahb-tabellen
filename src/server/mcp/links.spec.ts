import { createLinkBuilder } from './links';

describe('createLinkBuilder', () => {
  it('percent-encodes the Prüfidentifikator in the processes URL', () => {
    expect(createLinkBuilder({}).processesUrl('55 0/1&x')).toBe(
      'https://mako-prozesse.hochfrequenz.app/prozesse?pruefi=55%200%2F1%26x'
    );
  });
});
