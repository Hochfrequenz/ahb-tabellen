import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MatPaginator } from '@angular/material/paginator';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MockComponent } from 'ng-mocks';

import {
  BedingungService,
  BedingungText,
  BedingungUsage,
  BedingungUsageLine,
  BedingungUsagePruefi,
} from '../../../../core/api';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { BEDINGUNG_ROUTES } from '../../bedingung.routes';
import { BedingungPageComponent } from './bedingung-page.component';

const line = (over: Partial<BedingungUsageLine> = {}): BedingungUsageLine => ({
  segmentgroupKey: 'SG4',
  segmentCode: 'STS',
  dataElement: '9013',
  qualifier: null,
  lineName: 'Transaktionsgrund',
  lineAhbStatus: 'Muss [931]',
  sortPath: '0001',
  via: [null],
  ...over,
});

const pruefi = (id: string, lines: BedingungUsageLine[] = [line()]): BedingungUsagePruefi => ({
  pruefidentifikator: id,
  description: `Beschreibung ${id}`,
  lineCount: lines.length,
  lines,
});

const usage = (over: Partial<BedingungUsage> = {}): BedingungUsage => ({
  formatVersion: 'FV2610',
  bedingung: '931',
  page: 1,
  pageSize: 20,
  totalPruefis: 1,
  totalLines: 1,
  texts: [{ text: 'Format: ZZZ = +00', pruefidentifikatoren: ['55001'] }],
  generalTexts: [],
  pruefis: [pruefi('55001')],
  ...over,
});

describe('BedingungPageComponent', () => {
  let service: { getBedingungUsage: jest.Mock };
  let harness: RouterTestingHarness;
  let router: Router;

  const setup = async (answer: (p: unknown) => Observable<BedingungUsage>) => {
    service = { getBedingungUsage: jest.fn(answer) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'bedingung', children: BEDINGUNG_ROUTES }]),
        { provide: BedingungService, useValue: service },
      ],
    });
    TestBed.overrideComponent(BedingungPageComponent, {
      remove: { imports: [HeaderComponent] },
      add: { imports: [MockComponent(HeaderComponent)] },
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
  };

  const open = async (url: string): Promise<HTMLElement> => {
    await harness.navigateByUrl(url, BedingungPageComponent);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  };

  const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const cells = (row: Element): string => [...row.querySelectorAll('td')].map(text).join(' ');

  it('asks for page 1 with 20 Prüfidentifikatoren and shows title, scope and count', async () => {
    await setup(() => of(usage({ totalPruefis: 12, totalLines: 87 })));
    const el = await open('/bedingung/FV2610/UTILMDS/931');
    expect(service.getBedingungUsage).toHaveBeenCalledWith({
      'format-version': 'FV2610',
      format: 'UTILMDS',
      key: '931',
      page: 1,
      pageSize: 20,
    });
    expect(text(el.querySelector('h1'))).toBe('Verwendung der Bedingung [931]');
    expect(text(el.querySelector('[data-testid=scope]'))).toBe('FV2610 · UTILMDS');
    expect(text(el.querySelector('[data-testid=count]'))).toBe(
      '12 Prüfidentifikatoren · 87 Zeilen'
    );
    expect(text(el)).toContain('Text: Format: ZZZ = +00');
    expect(text(el)).not.toContain('Der Text unterscheidet sich');
  });

  it('shows several texts with the first five Prüfidentifikatoren and the sentence', async () => {
    const texts: BedingungText[] = [
      {
        text: 'Erster',
        pruefidentifikatoren: ['55001', '55002', '55003', '55004', '55005', '55006', '55007'],
      },
      { text: 'Zweiter', pruefidentifikatoren: ['55008'] },
    ];
    await setup(() => of(usage({ bedingung: '84', texts })));
    const el = await open('/bedingung/FV2610/UTILMDS/84');
    expect(text(el.querySelector('[data-testid=texts]'))).toBe(
      'Text: Erster gilt für: 55001, 55002, 55003, 55004, 55005 und 2 weitere ' +
        'Text: Zweiter gilt für: 55008 Der Text unterscheidet sich je nach Prüfidentifikator.'
    );
  });

  it('explains two texts of one Prüfidentifikator under a filter', async () => {
    const texts: BedingungText[] = [
      { text: 'Erster', pruefidentifikatoren: ['55001'] },
      { text: 'Zweiter', pruefidentifikatoren: ['55001'] },
    ];
    await setup(() => of(usage({ texts })));
    const el = await open('/bedingung/FV2610/UTILMDS/931?pruefi=55001');
    expect(service.getBedingungUsage).toHaveBeenCalledWith(
      expect.objectContaining({ pruefi: '55001' })
    );
    expect(text(el.querySelector('[data-testid=several-texts]'))).toBe(
      'Dieser Prüfidentifikator hat in verschiedenen Zeilen unterschiedliche Texte.'
    );
  });

  it.each([
    ['2P', 'Paket [2P]', '[301] ⊻ [315]'],
    ['UB1', 'UB-Bedingung [UB1]', '([931] ∧ [932] [490])'],
  ])('shows the expansion of %s as "Auflösung" with the keys as links', async (key, label, exp) => {
    await setup(() =>
      of(usage({ bedingung: key, texts: [{ text: exp, pruefidentifikatoren: ['55001'] }] }))
    );
    const el = await open(`/bedingung/FV2610/UTILMDS/${key}`);
    const texts = el.querySelector('[data-testid=texts]')!;
    expect(text(texts)).toBe(`${label} Auflösung: ${exp}`);
    const hrefs = [...texts.querySelectorAll('a')].map(a => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThanOrEqual(2);
    expect(hrefs[0]).toMatch(/^\/bedingung\/FV2610\/UTILMDS\/\d+$/);
  });

  it('shows the general text of a key reached only through a UB condition, labelled as such (932)', async () => {
    await setup(() =>
      of(usage({ bedingung: '932', texts: [], generalTexts: ['Format: HHMM = 2200'] }))
    );
    const el = await open('/bedingung/FV2610/UTILMD/932');
    const box = el.querySelector('[data-testid=texts]')!;
    expect(text(box)).toContain('Allgemeiner Text der Bedingung');
    expect(text(box)).toContain('Text: Format: HHMM = 2200');
    expect(text(box)).not.toContain('kein eigener Text');
    expect(box.querySelectorAll('[data-testid=general-texts]')).toHaveLength(1);
    expect(box.textContent).not.toContain('gilt für');
  });

  it('says that several versions of a general text exist', async () => {
    await setup(() =>
      of(usage({ bedingung: '491', texts: [], generalTexts: ['Fassung A', 'Fassung B'] }))
    );
    const el = await open('/bedingung/FV2410/UTILMD/491');
    expect(text(el.querySelector('[data-testid=several-versions]'))).toBe(
      'Von diesem Text gibt es in dieser Formatversion mehrere Fassungen.'
    );
  });

  it('links the keys in a general text, in the same Formatversion and format', async () => {
    await setup(() =>
      of(
        usage({
          bedingung: '490',
          texts: [],
          generalTexts: ['Siehe [301] und [UB1], nicht [1P0..1]'],
        })
      )
    );
    const el = await open('/bedingung/FV2610/UTILMD/490');
    const hrefs = [...el.querySelectorAll('[data-testid=general-texts] a')].map(a =>
      a.getAttribute('href')
    );
    expect(hrefs).toEqual(['/bedingung/FV2610/UTILMD/301', '/bedingung/FV2610/UTILMD/UB1']);
  });

  it('shows no text box at all for a key that is not used, only the one message (unknown)', async () => {
    await setup(() =>
      of(usage({ totalPruefis: 0, totalLines: 0, texts: [], generalTexts: [], pruefis: [] }))
    );
    const el = await open('/bedingung/FV2610/UTILMD/99999');
    expect(el.querySelector('[data-testid=texts]')).toBeNull();
    expect(el.querySelector('[data-testid=no-hit]')).not.toBeNull();
  });

  it('says so when the key has no text', async () => {
    await setup(() => of(usage({ texts: [] })));
    const el = await open('/bedingung/FV2610/UTILMDS/931');
    expect(text(el.querySelector('[data-testid=texts]'))).toBe(
      'Für diese Bedingung ist in den AHBs kein eigener Text hinterlegt.'
    );
  });

  describe('blocks', () => {
    const many = (n: number) =>
      usage({
        totalPruefis: n,
        pruefis: Array.from({ length: n }, (_, i) => pruefi(String(55001 + i))),
      });

    it('opens up to three blocks and renders their lines', async () => {
      await setup(() => of(many(3)));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(el.querySelectorAll('[data-testid=pruefi-block]')).toHaveLength(3);
      expect(el.querySelectorAll('tbody tr')).toHaveLength(3);
    });

    it('collapses all blocks above three and renders only the opened one', async () => {
      await setup(() => of(many(4)));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(el.querySelectorAll('tbody tr')).toHaveLength(0);
      (el.querySelectorAll('button[aria-expanded]')[1] as HTMLButtonElement).click();
      harness.detectChanges();
      expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
      expect(
        el.querySelectorAll('[data-testid=pruefi-block]')[1].querySelector('tbody')
      ).not.toBeNull();
    });
  });

  it('shows the line and links the hit with the escaped key, or the first via', async () => {
    const lines = [
      line({ via: [null, 'UB1'], qualifier: 'E01' }),
      line({ sortPath: '0002', via: ['2P', 'UB3'] }),
    ];
    await setup(() => of(usage({ pruefis: [pruefi('55001', lines)] })));
    const el = await open('/bedingung/FV2610/UTILMDS/931');
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(cells(rows[0])).toBe(
      'SG4 STS 9013 E01 Transaktionsgrund Muss [931] direkt, [UB1] AHB →'
    );
    expect(cells(rows[1])).toContain('- Transaktionsgrund Muss [931] [2P], [UB3] AHB →');
    expect(rows[0].querySelector('a')?.getAttribute('aria-label')).toBe(
      'AHB 55001 öffnen, Zeile SG4 STS 9013'
    );
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe(
      '/ahb/FV2610/55001?query=%5C%5B931%5C%5D'
    );
    expect(rows[1].querySelector('a')?.getAttribute('href')).toBe(
      '/ahb/FV2610/55001?query=%5C%5B2P%5C%5D'
    );
    // The Prüfidentifikator in the block header links to the AHB, too.
    expect(el.querySelector('[data-testid=pruefi-block] a')?.getAttribute('href')).toContain(
      '/ahb/FV2610/55001'
    );
  });

  describe('messages', () => {
    it('answers an invalid value with the value and the reason of the API', async () => {
      await setup(() =>
        throwError(() => ({
          status: 400,
          error: {
            message: 'Invalid bedingung: 12X. Expected one condition key: a condition ...',
          },
        }))
      );
      const el = await open('/bedingung/FV2610/UTILMDS/12X');
      expect(text(el.querySelector('[data-testid=error]'))).toContain(
        'Die Angabe „12X“ ist ungültig. Invalid bedingung: 12X. Expected one condition key'
      );
    });

    it('names the format version when the API names it', async () => {
      await setup(() =>
        throwError(() => ({
          status: 400,
          error: { message: 'Invalid format version: FV9999. Expected a known FVxxxx code' },
        }))
      );
      const el = await open('/bedingung/FV9999/UTILMDS/931');
      expect(text(el.querySelector('[data-testid=error]'))).toContain('Die Angabe „FV9999“');
    });

    it('offers no retry for an invalid value, but for a server error', async () => {
      await setup(() => throwError(() => ({ status: 400, error: { message: 'Invalid x: 1.' } })));
      let el = await open('/bedingung/FV2610/UTILMDS/1');
      expect(el.querySelector('[data-testid=error] button')).toBeNull();
      TestBed.resetTestingModule();
      await setup(() => throwError(() => ({ status: 503, error: {} })));
      el = await open('/bedingung/FV2610/UTILMDS/1');
      expect(el.querySelector('[data-testid=error] button')).not.toBeNull();
    });

    it('does not blame the user for a server error', async () => {
      await setup(() => throwError(() => ({ status: 500, error: { message: 'x' } })));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(text(el.querySelector('[data-testid=error]'))).toContain('konnte nicht geladen');
      expect(text(el.querySelector('[data-testid=error]'))).not.toContain('ungültig');
    });

    it('says that the Bedingung is not used (or does not exist)', async () => {
      await setup(() => of(usage({ totalPruefis: 0, totalLines: 0, texts: [], pruefis: [] })));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(text(el.querySelector('[data-testid=no-hit]'))).toBe(
        'Die Bedingung [931] wird in FV2610 (UTILMDS) in keiner Zeile eines AHB verwendet oder existiert nicht.'
      );
    });

    it('says it for the Prüfidentifikator under a filter, which can be removed', async () => {
      await setup(() => of(usage({ totalPruefis: 0, totalLines: 0, texts: [], pruefis: [] })));
      const el = await open('/bedingung/FV2610/UTILMDS/931?pruefi=55002');
      expect(text(el.querySelector('[data-testid=no-hit]'))).toBe(
        'Die Bedingung [931] wird in FV2610 (UTILMDS) im Prüfidentifikator 55002 in keiner Zeile verwendet.'
      );
      (el.querySelector('button[aria-label="Filter entfernen"]') as HTMLButtonElement).click();
      await harness.fixture.whenStable();
      expect(router.url).toBe('/bedingung/FV2610/UTILMDS/931');
    });
  });

  describe('filter and paging', () => {
    it('sets ?pruefi= on submit, keeping the rest of the URL, and asks again', async () => {
      await setup(() => of(usage()));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      const input = el.querySelector('input[name=pruefi]') as HTMLInputElement;
      input.value = ' 55001 ';
      input.dispatchEvent(new Event('input'));
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(router.url).toBe('/bedingung/FV2610/UTILMDS/931?pruefi=55001');
      expect(service.getBedingungUsage).toHaveBeenLastCalledWith(
        expect.objectContaining({ pruefi: '55001', page: 1 })
      );
      expect(el.querySelector('button[aria-label="Filter entfernen"]')).not.toBeNull();
    });

    it('shows the paginator only above one page and pages without touching the URL', async () => {
      await setup(p =>
        of(
          usage({
            totalPruefis: 45,
            page: (p as { page: number }).page,
            pruefis: [pruefi('55001')],
          })
        )
      );
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      const paginator = harness.fixture.debugElement.query(
        d => d.componentInstance instanceof MatPaginator
      ).componentInstance as MatPaginator;
      expect(paginator.length).toBe(45);
      expect(paginator.pageSize).toBe(20);

      paginator.nextPage();
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(service.getBedingungUsage).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, pageSize: 20 })
      );
      expect(router.url).toBe('/bedingung/FV2610/UTILMDS/931');
      expect(el.querySelector('mat-paginator')).not.toBeNull();
    });

    it('keeps texts, filter, counter and paginator in place, and the focus, while the next page loads', async () => {
      const next = new Subject<BedingungUsage>();
      await setup(p =>
        (p as { page: number }).page === 1
          ? of(usage({ totalPruefis: 45, pruefis: [pruefi('55001')] }))
          : next
      );
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      const nextButton = el.querySelector(
        'button.mat-mdc-paginator-navigation-next'
      ) as HTMLButtonElement;
      nextButton.focus();
      nextButton.click();
      harness.detectChanges();

      expect(el.querySelector('[data-testid=texts]')).not.toBeNull();
      expect(el.querySelector('input[name=pruefi]')).not.toBeNull();
      expect(el.querySelector('[data-testid=count]')).not.toBeNull();
      expect(el.querySelector('mat-paginator')).not.toBeNull();
      expect(el.querySelector('[aria-busy=true]')).not.toBeNull();
      expect(el.querySelector('[data-testid=loading]')).toBeNull();
      expect(document.activeElement).toBe(nextButton);

      next.next(usage({ totalPruefis: 45, page: 2, pruefis: [pruefi('55021')] }));
      harness.detectChanges();
      expect(el.querySelector('[aria-busy=true]')).toBeNull();
      expect(text(el.querySelector('[data-testid=pruefi-block]'))).toContain('55021');
      expect(el.querySelector('[role=status]')?.textContent).toBe('Seite 2 von 3');
      expect(document.activeElement).toBe(nextButton);
    });

    it('keeps the page readable when a page request fails, resets the page number and focuses the retry', async () => {
      let fail = true;
      await setup(p =>
        (p as { page: number }).page === 2 && fail
          ? throwError(() => ({ status: 500, error: {} }))
          : of(
              usage({
                totalPruefis: 45,
                page: (p as { page: number }).page,
                pruefis: [pruefi((p as { page: number }).page === 1 ? '55001' : '55021')],
              })
            )
      );
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      const paginator = harness.fixture.debugElement.query(
        d => d.componentInstance instanceof MatPaginator
      ).componentInstance as MatPaginator;
      (el.querySelector('button.mat-mdc-paginator-navigation-next') as HTMLButtonElement).click();
      harness.detectChanges(); // renders the message; the focus follows in a timeout, as in the app
      await new Promise(r => setTimeout(r));
      harness.detectChanges();

      expect(text(el.querySelector('[data-testid=page-error]'))).toContain('konnte nicht geladen');
      expect(el.querySelector('[data-testid=error]')).toBeNull();
      expect(text(el.querySelector('[data-testid=pruefi-block]'))).toContain('55001');
      for (const sel of [
        '[data-testid=texts]',
        '[data-testid=count]',
        'mat-paginator',
        'input[name=pruefi]',
      ]) {
        expect(el.querySelector(sel)).not.toBeNull();
      }
      expect(paginator.pageIndex).toBe(0);
      expect(el.querySelector('[role=status]')?.textContent).toBe('Seite 1 von 3');
      const retry = el.querySelector('[data-testid=page-error] button') as HTMLButtonElement;
      expect(document.activeElement).toBe(retry);

      fail = false;
      retry.click();
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(el.querySelector('[data-testid=page-error]')).toBeNull();
      expect(text(el.querySelector('[data-testid=pruefi-block]'))).toContain('55021');
      expect(el.querySelector('[role=status]')?.textContent).toBe('Seite 2 von 3');
    });

    describe('a refused filter', () => {
      const answer = (p: unknown) =>
        (p as { pruefi?: string }).pruefi === '12'
          ? throwError(() => ({
              status: 400,
              error: { message: 'Invalid Prüfidentifikator format: 12. Expected 5 digits.' },
            }))
          : of(usage({ totalPruefis: 45, pruefis: [pruefi('55001')] }));

      it('keeps the controls and the loaded page, shows the message at the filter and focuses the input', async () => {
        await setup(answer);
        const el = await open('/bedingung/FV2610/UTILMDS/931');
        const input = el.querySelector('input[name=pruefi]') as HTMLInputElement;
        input.value = '12';
        input.dispatchEvent(new Event('input'));
        el.querySelector('form')!.dispatchEvent(new Event('submit'));
        await harness.fixture.whenStable();
        harness.detectChanges();
        await new Promise(r => setTimeout(r));
        harness.detectChanges();

        expect(text(el.querySelector('[data-testid=filter-error]'))).toBe(
          'Die Angabe „12“ ist ungültig. Invalid Prüfidentifikator format: 12. Expected 5 digits.'
        );
        expect(el.querySelector('[data-testid=error]')).toBeNull();
        expect(el.querySelector('input[name=pruefi]')).toBe(input);
        expect(input.value).toBe('12');
        expect(el.querySelector('[data-testid=texts]')).not.toBeNull();
        expect(el.querySelector('[data-testid=count]')).not.toBeNull();
        expect(el.querySelector('[data-testid=pruefi-block]')).not.toBeNull();
        expect(el.querySelector('mat-paginator')).not.toBeNull();
        expect(document.activeElement).toBe(input);

        (el.querySelector('button[aria-label="Filter entfernen"]') as HTMLButtonElement).click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(el.querySelector('[data-testid=filter-error]')).toBeNull();
        expect(router.url).toBe('/bedingung/FV2610/UTILMDS/931');
      });

      it('shows the filter with the message when the first load is refused', async () => {
        await setup(answer);
        const el = await open('/bedingung/FV2610/UTILMDS/931?pruefi=12');
        expect(text(el.querySelector('[data-testid=filter-error]'))).toContain('„12“ ist ungültig');
        expect(el.querySelector('input[name=pruefi]')).not.toBeNull();
        expect(el.querySelector('button[aria-label="Filter entfernen"]')).not.toBeNull();
        expect(el.querySelector('[data-testid=error]')).toBeNull();
      });
    });

    it('has no paginator for a single page', async () => {
      await setup(() => of(usage()));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(el.querySelector('mat-paginator')).toBeNull();
    });
  });

  describe('the focus after "Erneut versuchen"', () => {
    const failure = () => throwError(() => ({ status: 500, error: {} }));
    const page1 = usage({ totalPruefis: 45, pruefis: [pruefi('55001')] });
    const page2 = usage({ totalPruefis: 45, page: 2, pruefis: [pruefi('55021')] });
    const find = (el: HTMLElement, selector: string) => el.querySelector(selector) as HTMLElement;
    const settle = async () => {
      harness.detectChanges();
      await new Promise(r => setTimeout(r)); // the focus of a failed page change follows in a timeout
      harness.detectChanges();
    };

    /** Page 1 shown, the change to page 2 failed; `retry` is the answer to the next request. */
    const failedPageChange = async (retry: Subject<BedingungUsage>) => {
      let calls = 0;
      await setup(p => {
        if ((p as { page: number }).page === 1) return of(page1);
        return calls++ === 0 ? failure() : retry;
      });
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      find(el, 'button.mat-mdc-paginator-navigation-next').click();
      await settle();
      return el;
    };

    it('stays in the results area through a retry of the first load', async () => {
      const second = new Subject<BedingungUsage>();
      const third = new Subject<BedingungUsage>();
      const answers = [failure(), second, third];
      await setup(() => answers.shift()!);
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      const button = () => find(el, '[data-testid=error] button');

      button().focus();
      button().click();
      harness.detectChanges();
      const target = find(el, '[data-testid=retry-focus]');
      expect(document.activeElement).toBe(target);
      expect(text(target)).toBe('Verwendung');

      second.error({ status: 500, error: {} }); // fails again
      await settle();
      expect(button()).not.toBeNull();
      expect(document.activeElement).toBe(target);

      button().click();
      third.next(page1);
      await settle();
      expect(find(el, '[data-testid=pruefi-block]')).not.toBeNull();
      expect(document.activeElement).toBe(target);
    });

    it('moves there also when the click looks like one of the mouse', async () => {
      const answers = [failure(), new Subject<BedingungUsage>()];
      await setup(() => answers.shift()!);
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      find(el, '[data-testid=error] button').dispatchEvent(
        new MouseEvent('click', { bubbles: true, detail: 1 })
      );
      expect(document.activeElement?.getAttribute('data-testid')).toBe('retry-focus');
    });

    it('stays before the list while a page change is repeated and after its success', async () => {
      const answer = new Subject<BedingungUsage>();
      const el = await failedPageChange(answer);
      find(el, '[data-testid=page-error] button').click();
      harness.detectChanges();
      const target = find(el, '[data-testid=page-retry-focus]');
      expect(document.activeElement).toBe(target);
      expect(text(target)).toBe('Prüfidentifikatoren');

      answer.next(page2);
      await settle();
      expect(document.activeElement).toBe(target);
    });

    it('goes to the new button when the page change fails again', async () => {
      const answer = new Subject<BedingungUsage>();
      const el = await failedPageChange(answer);
      find(el, '[data-testid=page-error] button').click();
      harness.detectChanges();
      expect(document.activeElement?.getAttribute('data-testid')).toBe('page-retry-focus');

      answer.error({ status: 500, error: {} });
      await settle();
      expect(document.activeElement).toBe(find(el, '[data-testid=page-error] button'));
    });

    it.each(['the filter input', 'nothing'])(
      'is not taken back when the reader has moved on to %s',
      async where => {
        const answer = new Subject<BedingungUsage>();
        const el = await failedPageChange(answer);
        find(el, '[data-testid=page-error] button').click();
        const input = find(el, 'input[name=pruefi]');
        input.focus();
        if (where === 'nothing') input.blur();

        answer.error({ status: 500, error: {} });
        await settle();
        expect(find(el, '[data-testid=page-error] button')).not.toBeNull();
        expect(document.activeElement).toBe(where === 'nothing' ? document.body : input);
      }
    );

    it('has a label that screen readers find only while it has the focus', async () => {
      await setup(() => of(page1));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      for (const selector of ['[data-testid=retry-focus]', '[data-testid=page-retry-focus]']) {
        const target = find(el, selector);
        expect(target.getAttribute('aria-hidden')).toBe('true');
        target.focus();
        expect(target.hasAttribute('aria-hidden')).toBe(false);
        target.blur();
        expect(target.getAttribute('aria-hidden')).toBe('true');
      }
    });

    // jsdom cannot scroll, see the AHB page.
    it('has nothing focusable around the results', async () => {
      await setup(() => of(page1));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(find(el, '[data-testid=pruefi-block]').closest('[tabindex]')).toBeNull();
    });
  });
});
