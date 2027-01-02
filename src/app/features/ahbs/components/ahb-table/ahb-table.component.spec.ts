import { AhbTableComponent } from './ahb-table.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HighlightDirective } from '../../../../shared/directives/highlight.directive';
import { environment } from '../../../../environments/environment';
import { Ahb, AhbMigLinks } from '../../../../core/api';
import { MigElementDetailsComponent } from '../../../mig/components/mig-element-details/mig-element-details.component';

const line: Ahb['lines'][number] = {
  ahb_expression: 'Muss',
  conditions: '',
  data_element: '',
  guid: 'g1',
  index: 0,
  name: '',
  section_name: 'Nachrichten-Kopfsegment',
  segment_code: 'UNH',
  segment_group_key: '',
  value_pool_entry: '',
  line_type: 'segment',
};

const migLinks: AhbMigLinks = {
  mig: {
    formatVersion: 'FV2610',
    format: 'MSCONS',
    versionsnummer: '2.5',
    gueltigVon: null,
    gueltigBis: null,
  },
  links: [
    {
      guid: 'g1',
      node: '2',
      exact: true,
      element: {
        type: 'segment',
        key: 'UNH',
        name: 'Nachrichten-Kopfsegment',
        statusSpecification: 'M',
      },
    },
  ],
};

describe('AhbTableComponent', () => {
  beforeEach(async () => MockBuilder(AhbTableComponent));

  it('should render', () => {
    const fixture = MockRender(AhbTableComponent, {
      lines: [],
    });
    ngMocks.formatHtml(fixture);
  });

  it.each([
    ['FV2310', null],
    ['FV2404', `${environment.ebdBaseUrl}/ebd/?formatversion=FV2404&ebd=E_0401`],
  ])(
    'links the EBD only if the EBD app has the format version (%s)',
    async (formatVersion, href) => {
      await MockBuilder(AhbTableComponent).keep(HighlightDirective);
      MockRender(AhbTableComponent, {
        lines: [{ ...line, value_pool_entry: 'E_0401', ebd_key: 'E_0401' }],
        formatVersion,
        pruefi: '13002',
      });
      const links = ngMocks.findAll('a').map(a => a.nativeElement.getAttribute('href'));
      expect(links).toEqual(href ? [href] : []);
      // Without a link the value stays visible as plain text.
      expect(ngMocks.formatText(ngMocks.find('tbody'))).toContain('E_0401');
    }
  );

  it('has no MIG column without MIG links', () => {
    MockRender(AhbTableComponent, { lines: [line], formatVersion: 'FV2610', pruefi: '13002' });
    expect(ngMocks.findAll('th').map(th => ngMocks.formatText(th))).not.toContain('MIG');
    // Without id_path there are no segment group brackets either.
    expect(ngMocks.findAll('td[data-guide]')).toHaveLength(0);
  });

  it('opens and closes the MIG details of a line', async () => {
    const fixture = MockRender(AhbTableComponent, {
      lines: [line],
      formatVersion: 'FV2610',
      pruefi: '13002',
      migLinks,
    });
    expect(ngMocks.findAll('th').map(th => ngMocks.formatText(th))).toContain('MIG');
    const button = ngMocks.find('button[aria-expanded]');
    expect(ngMocks.formatText(button)).toContain('UNH');
    expect(ngMocks.findAll(MigElementDetailsComponent)).toHaveLength(0);

    ngMocks.click(button);
    fixture.detectChanges();
    await fixture.whenStable(); // the details are a deferred block
    fixture.detectChanges();
    const details = ngMocks.find(MigElementDetailsComponent);
    expect(details.componentInstance.link()).toBe(migLinks.links[0]);

    ngMocks.click(button);
    fixture.detectChanges();
    expect(ngMocks.findAll(MigElementDetailsComponent)).toHaveLength(0);
  });

  it('collapses only the clicked one of two neighbouring SG8', () => {
    const rows: [string, string, string][] = [
      // guid, segment, id_path
      ['sg8a', '', 'SG4>SG8+Z79>'],
      ['seqa', 'SEQ', 'SG4>SG8+Z79>SEQ>'],
      ['sg8b', '', 'SG4>SG8+ZH0>'],
      ['seqb', 'SEQ', 'SG4>SG8+ZH0>SEQ>'],
    ];
    const lines = rows.map(([guid, seg, id_path], index) => ({
      ...line,
      guid,
      index,
      id_path,
      segment_group_key: 'SG8',
      segment_code: seg,
      line_type: seg ? 'segment' : 'segment_group',
    }));
    const links: AhbMigLinks = {
      ...migLinks,
      links: rows.map(([guid]) => ({
        ...migLinks.links[0],
        guid,
        element: { ...migLinks.links[0].element, key: guid },
      })),
    };
    const fixture = MockRender(AhbTableComponent, {
      lines,
      formatVersion: 'FV2610',
      pruefi: '55001',
      migLinks: links,
    });
    expect(ngMocks.findAll('td[data-guide]')).toHaveLength(4);
    const visible = () =>
      ngMocks
        .findAll('tbody button[aria-expanded][title^="MIG"]')
        .map(b => ngMocks.formatText(b).replace(' ▾', ''));
    expect(visible()).toEqual(['sg8a', 'seqa', 'sg8b', 'seqb']);

    const toggles = ngMocks.findAll('button[aria-label^="Einklappen"]');
    expect(toggles).toHaveLength(2);
    // WCAG 2.2 minimum target size: 24px.
    expect(toggles[0].nativeElement.classList).toContain('h-6');
    expect(toggles[0].nativeElement.classList).toContain('w-6');
    ngMocks.click(toggles[0]);
    fixture.detectChanges();
    expect(visible()).toEqual(['sg8a', 'sg8b', 'seqb']); // first SG8 folded, second untouched

    ngMocks.click(ngMocks.find('button[aria-label^="Ausklappen"]'));
    fixture.detectChanges();
    expect(visible()).toEqual(['sg8a', 'seqa', 'sg8b', 'seqb']);
  });

  describe('with the MIG view off', () => {
    let original: boolean;
    beforeEach(() => {
      original = environment.enableMigView;
      environment.enableMigView = false;
    });
    afterEach(() => (environment.enableMigView = original));

    it('draws no segment group brackets, even for lines with id_path', () => {
      const lines = [
        { ...line, guid: 'sg8', id_path: 'SG4>SG8+Z79>', line_type: 'segment_group' },
        { ...line, guid: 'seq', index: 1, id_path: 'SG4>SG8+Z79>SEQ>' },
      ];
      const fixture = MockRender(AhbTableComponent, {
        lines,
        formatVersion: 'FV2610',
        pruefi: '55001',
      });
      const table = fixture.point.componentInstance;
      expect(table.guides()).toEqual([]);
      expect(table.hasGuides()).toBe(false);
      expect(ngMocks.findAll('td[data-guide]')).toHaveLength(0);
    });
  });

  describe('search hits and folding', () => {
    beforeEach(() => MockBuilder(AhbTableComponent).keep(HighlightDirective));

    // guid, line type, id_path, text
    const rows: [string, string, string, string][] = [
      ['sg8a', 'segment_group', 'SG4>SG8+Z79>', 'Kopf A'],
      ['a1', 'segment', 'SG4>SG8+Z79>SEQ>', 'Treffer'],
      ['sg8b', 'segment_group', 'SG4>SG8+ZH0>', 'Kopf B'],
      ['b1', 'segment', 'SG4>SG8+ZH0>SEQ>', 'Treffer'],
      ['b2', 'segment', 'SG4>SG8+ZH0>RFF>', 'Treffer'],
    ];
    const lines = rows.map(([guid, line_type, id_path, section_name], index) => ({
      ...line,
      guid,
      index,
      id_path,
      line_type,
      section_name,
      segment_code: '',
      segment_group_key: 'SG8',
    }));

    const render = async () => {
      const fixture = MockRender(AhbTableComponent, {
        lines,
        formatVersion: 'FV2610',
        pruefi: '55001',
        highlight: 'Treffer',
      });
      await fixture.whenStable();
      return fixture;
    };

    it('keeps the current hit when a group before it is folded', async () => {
      const fixture = await render();
      const table = fixture.point.componentInstance;
      expect(table.markElements()).toHaveLength(3);
      table.nextResult();
      table.nextResult();
      const current = table.markElements()[2];

      ngMocks.click(ngMocks.findAll('button[aria-label^="Einklappen"]')[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(table.markElements()).toHaveLength(2);
      expect(table.markIndex()).toBe(1);
      expect(table.markElements()[1]).toBe(current);
    });

    it('moves to the next visible hit and marks it when the current one is folded away', async () => {
      const withGroupC = [
        ...lines,
        { ...lines[2], guid: 'sg8c', index: 5, id_path: 'SG4>SG8+Z01>', section_name: 'Kopf C' },
        { ...lines[3], guid: 'c1', index: 6, id_path: 'SG4>SG8+Z01>SEQ>' },
      ];
      const fixture = MockRender(AhbTableComponent, {
        lines: withGroupC,
        formatVersion: 'FV2610',
        pruefi: '55001',
        highlight: 'Treffer',
      });
      await fixture.whenStable();
      const table = fixture.point.componentInstance;
      const scrolled = jest.fn();
      table.scrollToElement.subscribe(scrolled);
      expect(table.markElements()).toHaveLength(4); // a1, b1, b2, c1
      table.nextResult(); // b1
      const c1 = table.markElements()[3];
      scrolled.mockClear();

      // Fold the second SG8: b1 and b2 go, c1 is the next hit still visible.
      ngMocks.click(ngMocks.findAll('button[aria-label^="Einklappen"]')[1]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(table.markElements()).toHaveLength(2);
      expect(table.markElements()[table.markIndex()]).toBe(c1);
      expect(c1.classList).toContain('bg-orange-500');
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ element: c1 }));
    });

    it('keeps the current hit, without scrolling, when a condition text is expanded', async () => {
      const fixture = await render();
      const table = fixture.point.componentInstance;
      table.nextResult();
      const scrolled = jest.fn();
      table.scrollToElement.subscribe(scrolled);

      table.toggleExpand(1);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(table.markIndex()).toBe(1);
      expect(scrolled).not.toHaveBeenCalled();
    });
  });

  describe('search from a linked line', () => {
    // Hits for "treffer" in the rows 0, 2, 4 and 5; rows 2 and 3 belong to one group.
    const rows: [string, string, string][] = [
      ['UNH>', 'segment', 'treffer'],
      ['SG2>', 'segment_group', ''],
      ['SG2>NAD>', 'segment', 'treffer'],
      ['SG2>CTA>', 'segment', 'einzig'],
      ['UNT>', 'segment', 'treffer'],
      ['UNZ>', 'segment', 'treffer'],
    ];
    const lines: Ahb['lines'] = rows.map(([id_path, line_type, name], index) => ({
      ...line,
      guid: id_path,
      index,
      id_path,
      line_type,
      name,
      section_name: '',
    }));

    beforeEach(async () => {
      await MockBuilder(AhbTableComponent).keep(HighlightDirective);
      jest.useFakeTimers();
    });
    afterEach(() => jest.useRealTimers());

    const render = (linkedLine?: string, highlight = 'treffer', tableLines = lines) => {
      const scrolled: HTMLElement[] = [];
      const fixture = MockRender(
        `<app-ahb-table
          [lines]="lines"
          formatVersion="FV2610"
          pruefi="13002"
          [highlight]="highlight"
          [linkedLine]="linkedLine"
          (scrollToElement)="scroll($event.element)" />`,
        {
          lines: tableLines,
          highlight,
          linkedLine,
          scroll: (element: HTMLElement) => scrolled.push(element),
        }
      );
      const settle = () => {
        fixture.detectChanges();
        jest.advanceTimersByTime(10);
        fixture.detectChanges();
      };
      settle();
      const table: AhbTableComponent = ngMocks.find('app-ahb-table').componentInstance;
      const element: HTMLElement = ngMocks.find('app-ahb-table').nativeElement;
      // What the counter shows, and the hit marked as the current one (-1: none).
      const state = () => [
        table.markIndex() + 1,
        table.markElements().findIndex(m => m.classList.contains('bg-orange-500')),
      ];
      const next = () => (table.nextResult(), settle(), state());
      const previous = () => (table.previousResult(), settle(), state());
      const set = (inputs: { linkedLine?: string; highlight?: string }) => {
        Object.assign(fixture.componentInstance, inputs);
        settle();
      };
      return { table, element, scrolled, settle, state, next, previous, set };
    };

    // linked line, hit reached by the first "next"
    it.each([
      ['on a hit', 'SG2>NAD>', 3],
      ['between two hits', 'SG2>CTA>', 3],
      ['before the first hit', 'SG2>', 2],
      ['on the last hit', 'UNZ>', 1],
      ['on the first hit', 'UNH>', 2],
      ['missing in the table', 'NOPE>', 1],
    ])('starts at a linked line %s', (_, linked, next) => {
      const first = render(linked);
      expect(first.state()).toEqual([0, -1]);
      expect(first.next()).toEqual([next, next - 1]);
      expect(first.scrolled.at(-1)).toBe(first.table.markElements()[next - 1]);
      ngMocks.flushTestBed();
    });

    it.each([
      ['on a hit', 'SG2>NAD>', 1],
      ['between two hits', 'SG2>CTA>', 2],
      ['before the first hit', 'SG2>', 1],
      ['on the last hit', 'UNZ>', 3],
      ['on the first hit', 'UNH>', 4],
      ['missing in the table', 'NOPE>', 4],
    ])('goes back from a linked line %s', (_, linked, previous) => {
      const table = render(linked);
      expect(table.previous()).toEqual([previous, previous - 1]);
    });

    it('steps and wraps around as usual after the first jump', () => {
      const { next, previous } = render('SG2>CTA>');
      expect(next()).toEqual([3, 2]);
      expect(next()).toEqual([4, 3]);
      expect(next()).toEqual([1, 0]);
      expect(previous()).toEqual([4, 3]);
    });

    it('takes the place of a folded linked line, not of the top', () => {
      const { element, settle, state, next } = render('SG2>CTA>');
      element.querySelector<HTMLButtonElement>('button[aria-label^="Einklappen"]')!.click();
      settle();
      expect(element.querySelector('tr[aria-current]')).toBeNull();
      expect(state()).toEqual([0, -1]);
      expect(next()).toEqual([2, 1]); // UNT, the first visible hit after the folded line
    });

    describe('with a hit in the folded conditions of a row above', () => {
      // The search opens row 0: hits in the rows 0 (name), 0 (folded text), 2, 4 and 5.
      const folded = lines.map((l, i) =>
        i === 0 ? { ...l, conditions: '[1] eins[2] treffer versteckt' } : l
      );
      const foldAway = () => {
        const view = render('SG2>CTA>', 'treffer', folded);
        const toggle = () =>
          view.element.querySelector<HTMLButtonElement>('.conditions-column button')!;
        const fold = () => {
          expect(toggle().textContent).toContain('weniger anzeigen');
          toggle().click();
          view.settle();
        };
        return { ...view, toggle, fold };
      };

      it.each([
        ['next', 3],
        ['previous', 2],
      ] as const)('finds the %s hit from the linked line after "weniger"', (step, counter) => {
        const view = foldAway();
        view.fold();
        // Folded for good: the search does not open the row again.
        expect(view.toggle().textContent).toContain('mehr anzeigen');
        expect(view.table.markElements()).toHaveLength(4);
        expect(view.state()).toEqual([0, -1]);
        expect(view[step]()).toEqual([counter, counter - 1]);
      });

      it('leaves a user on a hit further down where he is', () => {
        const view = foldAway();
        expect(view.next()).toEqual([4, 3]); // row 4
        const current = view.table.markElements()[3];
        view.scrolled.length = 0;
        view.fold();
        expect(view.state()).toEqual([3, 2]);
        expect(view.table.markElements()[2]).toBe(current);
        expect(view.scrolled).toEqual([]);
      });

      it('moves on to the next hit if the current one is folded away', () => {
        const view = foldAway();
        view.next();
        view.previous(); // row 2
        expect(view.previous()).toEqual([2, 1]); // the folded hit
        view.fold();
        expect(view.state()).toEqual([2, 1]); // row 2 again, now the second hit
        expect(view.scrolled.at(-1)).toBe(view.table.markElements()[1]);
        expect(view.table.markElements()[1].isConnected).toBe(true);
      });
    });

    it('starts a new search term at the first hit, as without a link', () => {
      const { set, state } = render('SG2>CTA>');
      set({ highlight: 'treff' });
      expect(state()).toEqual([1, 0]);
    });

    it('starts at the new place when another line is linked', () => {
      const { set, state, next } = render('SG2>CTA>');
      next();
      set({ linkedLine: 'UNT>' });
      expect(state()).toEqual([0, -1]);
      expect(next()).toEqual([4, 3]);
    });

    it.each(['UNH>', 'SG2>CTA>', 'UNZ>'])('reaches the only hit from %s', linked => {
      const { next, previous } = render(linked, 'einzig');
      expect(next()).toEqual([1, 0]);
      expect(next()).toEqual([1, 0]);
      expect(previous()).toEqual([1, 0]);
    });

    it('does nothing without a hit', () => {
      const { next, previous, scrolled } = render('UNT>', 'nirgends');
      scrolled.length = 0;
      next();
      previous();
      expect(scrolled).toEqual([]);
    });

    it('starts at the first hit without a linked line', () => {
      const { state, next } = render();
      expect(state()).toEqual([1, 0]);
      expect(next()).toEqual([2, 1]);
    });
  });

  describe('keys in the conditions column', () => {
    const withConditions = async (conditions: string, pruefi = '55001', highlight?: string) => {
      // Drop the mocks of the outer beforeEach: the real RouterLink and HighlightDirective are the point.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const fixture = TestBed.createComponent(AhbTableComponent);
      fixture.componentRef.setInput('lines', [{ ...line, conditions }]);
      fixture.componentRef.setInput('formatVersion', 'FV2610');
      fixture.componentRef.setInput('pruefi', pruefi);
      fixture.componentRef.setInput('highlight', highlight);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector(
        'td.conditions-column'
      ) as HTMLElement;
    };

    it('links [N], [NP] and [UBN], also inside a text, to the page of the detailed format', async () => {
      const cell = await withConditions('[931] Format wie [2P] oder [UB1], aber nicht [1P0..1]');
      const links = [...cell.querySelectorAll('a')];
      expect(links.map(a => a.getAttribute('href'))).toEqual([
        '/bedingung/FV2610/UTILMDS/931',
        '/bedingung/FV2610/UTILMDS/2P',
        '/bedingung/FV2610/UTILMDS/UB1',
      ]);
      expect(links.map(a => a.textContent)).toEqual(['[931]', '[2P]', '[UB1]']);
      for (const a of links) {
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toBe('noopener');
      }
      expect(links[0].getAttribute('title')).toBe('Verwendung von [931] anzeigen');
      // The text is kept as it is, including what is no key.
      expect(cell.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        '[931] Format wie [2P] oder [UB1], aber nicht [1P0..1]'
      );
    });

    it('links each key of a line with several conditions, in the plain format of a plain pruefi', async () => {
      const cell = await withConditions('[1] Text\n[2] Anderer Text', '11001');
      expect([...cell.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual([
        '/bedingung/FV2610/UTILMD/1',
      ]);
    });

    it('renders no link when the format of the Prüfidentifikator is unknown, but the text', async () => {
      const cell = await withConditions('[931] Text', '12345');
      expect(cell.querySelectorAll('a')).toHaveLength(0);
      expect(cell.textContent).toContain('[931] Text');
    });

    it.each([undefined, 'img'])(
      'shows markup in a text as text, never as elements (search: %s)',
      async term => {
        const text = 'Text <img src=x onerror=alert(1)> <b>fett</b> &lt;';
        const cell = await withConditions(`[931] ${text}`, '55001', term);
        expect(cell.querySelector('img, b')).toBeNull();
        expect(cell.textContent).toContain(text);
      }
    );

    it('highlights inside the link and in the plain parts', async () => {
      const cell = await withConditions('[931] Format [932]', '55001', '931|Format');
      expect(cell.querySelector('a mark')?.textContent).toBe('931');
      expect([...cell.querySelectorAll('mark')].map(m => m.textContent)).toEqual(['931', 'Format']);
    });
  });

  describe('links to single lines', () => {
    const lines: Ahb['lines'] = [
      { ...line, id_path: 'UNH>' },
      { ...line, guid: 'g2', id_path: 'BGM>', segment_code: 'BGM', conditions: 'treffer' },
      { ...line, guid: 'g3', id_path: 'SG2+MS>', segment_code: 'NAD', conditions: 'treffer' },
    ];

    // Bound in a template, so that nothing emitted during the first rendering is missed.
    const render = (inputs: { linkedLine?: string; highlight?: string } = {}) => {
      const scrolled: { element: HTMLElement; offsetY: number }[] = [];
      const fixture = MockRender(
        `<app-ahb-table
          [lines]="lines"
          formatVersion="FV2610"
          pruefi="13002"
          [highlight]="highlight"
          [linkedLine]="linkedLine"
          [migLinks]="migLinks"
          (scrollToElement)="scroll($event)" />`,
        {
          lines,
          highlight: inputs.highlight,
          linkedLine: inputs.linkedLine,
          migLinks: null as AhbMigLinks | null,
          scroll: (event: { element: HTMLElement; offsetY: number }) => scrolled.push(event),
        }
      );
      const host = ngMocks.find('app-ahb-table');
      const table: AhbTableComponent = host.componentInstance;
      const element: HTMLElement = host.nativeElement;
      const rows = () => [...element.querySelectorAll('tbody tr')];
      const buttons = () => [...element.querySelectorAll<HTMLButtonElement>('[data-line-link]')];
      return { fixture, table, rows, buttons, scrolled, element };
    };

    beforeEach(async () => {
      await MockBuilder(AhbTableComponent).keep(HighlightDirective);
      jest.useFakeTimers();
    });
    afterEach(() => jest.useRealTimers());

    const settle = (fixture: { detectChanges(): void }) => {
      fixture.detectChanges();
      jest.advanceTimersByTime(10);
      fixture.detectChanges();
    };

    it('offers one named control per line, only one of them in the tab order', () => {
      const { fixture, buttons, rows } = render();
      settle(fixture);
      expect(buttons().map(b => b.getAttribute('aria-label'))).toEqual([
        'Link zu Zeile 1 kopieren: UNH',
        'Link zu Zeile 2 kopieren: BGM',
        'Link zu Zeile 3 kopieren: NAD',
      ]);
      expect(buttons().map(b => b.tabIndex)).toEqual([0, -1, -1]);
      // Nothing that would end up in copied table text.
      expect(rows()[0].querySelector('td')?.textContent?.trim()).toBe('');
    });

    it('moves between the controls with the arrow keys, Home and End', () => {
      const { fixture, buttons, element } = render();
      document.body.append(element);
      settle(fixture);
      buttons()[0].focus();
      const press = (key: string) => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
        return buttons().indexOf(document.activeElement as HTMLButtonElement);
      };
      expect(press('ArrowDown')).toBe(1);
      expect(buttons().map(b => b.tabIndex)).toEqual([-1, 0, -1]);
      expect(press('End')).toBe(2);
      expect(press('ArrowDown')).toBe(2);
      expect(press('ArrowUp')).toBe(1);
      expect(press('Home')).toBe(0);
      element.remove();
    });

    it('copies the address of the page with the line', async () => {
      const writeText = jest.fn(() => Promise.resolve());
      Object.assign(navigator, { clipboard: { writeText } });
      window.history.replaceState(null, '', '/ahb/FV2610/13002?query=abc');
      const { fixture, buttons, element } = render();
      settle(fixture);
      buttons()[2].click();
      await Promise.resolve();
      fixture.detectChanges();
      const url = new URL((writeText.mock.calls[0] as unknown as string[])[0]);
      expect(url.pathname).toBe('/ahb/FV2610/13002');
      expect(url.searchParams.get('query')).toBe('abc');
      expect(url.searchParams.get('zeile')).toBe('SG2+MS>');
      expect(element.querySelector('[role="status"]')?.textContent).toContain('Link kopiert.');
      window.history.replaceState(null, '', '/');
    });

    it('says so if the link cannot be copied', async () => {
      Object.assign(navigator, { clipboard: undefined });
      const { fixture, buttons, element } = render();
      settle(fixture);
      buttons()[0].click();
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();
      expect(element.querySelector('[role="status"]')?.textContent).toContain(
        'Der Link konnte nicht kopiert werden.'
      );
    });

    it('marks the linked line, scrolls to it and starts the tab order there', () => {
      const { fixture, rows, buttons, scrolled } = render({ linkedLine: 'SG2+MS>' });
      settle(fixture);
      expect(rows().map(r => r.getAttribute('aria-current'))).toEqual([null, null, 'location']);
      expect(rows()[2].classList).toContain('ahb-linked-row');
      expect(buttons()[2].getAttribute('aria-label')).toBe(
        'Verlinkte Zeile. Link zu Zeile 3 kopieren: NAD'
      );
      expect(buttons().map(b => b.tabIndex)).toEqual([-1, -1, 0]);
      expect(scrolled.map(s => s.element)).toEqual([rows()[2]]);
    });

    it('does not let the search scroll away from the linked line until the user steps on', () => {
      const { fixture, table, rows, scrolled } = render({
        linkedLine: 'SG2+MS>',
        highlight: 'treffer',
      });
      settle(fixture);
      expect(rows()[1].querySelector('mark')).not.toBeNull();
      expect(scrolled.map(s => s.element)).toEqual([rows()[2]]);
      table.nextResult();
      // Nothing after the linked line: round to the first hit.
      expect(scrolled[1].element).toBe(rows()[1].querySelector('mark'));
    });

    it('keeps the linked line below the sticky table header', () => {
      const height = jest
        .spyOn(HTMLTableSectionElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ height: 56 } as DOMRect);
      const { fixture, scrolled } = render({ linkedLine: 'SG2+MS>' });
      settle(fixture);
      expect(scrolled.map(s => s.offsetY)).toEqual([64]);
      height.mockRestore();
    });

    // The MIG column arrives after the lines and changes the row heights.
    const addMigColumn = (fixture: ReturnType<typeof render>['fixture']) => {
      (fixture.componentInstance as unknown as { migLinks: AhbMigLinks }).migLinks = migLinks;
      settle(fixture);
    };

    it('scrolls to the linked line again when the MIG column arrives', () => {
      const { fixture, scrolled } = render({ linkedLine: 'SG2+MS>' });
      settle(fixture);
      addMigColumn(fixture);
      expect(scrolled).toHaveLength(2);
    });

    it.each(['wheel', 'touchstart', 'pointerdown', 'mousedown', 'keydown'])(
      'does not scroll back once the user has acted (%s)',
      type => {
        const { fixture, scrolled } = render({ linkedLine: 'SG2+MS>' });
        settle(fixture);
        document.body.dispatchEvent(new Event(type, { bubbles: true }));
        addMigColumn(fixture);
        expect(scrolled).toHaveLength(1);
      }
    );

    it.each([false, true])(
      'scrolls again when a late web font has arrived, unless the user has acted (%s)',
      async acted => {
        let arrive = () => {};
        const ready = new Promise<void>(resolve => (arrive = resolve));
        Object.defineProperty(document, 'fonts', { value: { ready }, configurable: true });
        const { fixture, scrolled } = render({ linkedLine: 'SG2+MS>' });
        settle(fixture);
        if (acted) document.body.dispatchEvent(new Event('wheel'));
        arrive();
        await ready;
        expect(scrolled).toHaveLength(acted ? 1 : 2);
        delete (document as { fonts?: unknown }).fonts;
      }
    );

    it('leaves the arrow keys alone while a modifier is held', () => {
      const { fixture, buttons, element } = render();
      document.body.append(element);
      settle(fixture);
      buttons()[0].focus();
      buttons()[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true })
      );
      expect(document.activeElement).toBe(buttons()[0]);
      element.remove();
    });

    it('leaves the table at the top for a line that does not exist', () => {
      const { fixture, rows, scrolled } = render({ linkedLine: 'NOPE>', highlight: 'treffer' });
      settle(fixture);
      expect(rows().some(r => r.hasAttribute('aria-current'))).toBe(false);
      expect(scrolled).toEqual([]);
    });
  });
});
