import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MatPaginator } from '@angular/material/paginator';
import { Observable, of, throwError } from 'rxjs';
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

  it('leaves out "gilt für" and the sentence under a filter', async () => {
    const texts: BedingungText[] = [
      { text: 'Erster', pruefidentifikatoren: ['55001'] },
      { text: 'Zweiter', pruefidentifikatoren: ['55001'] },
    ];
    await setup(() => of(usage({ texts })));
    const el = await open('/bedingung/FV2610/UTILMDS/931?pruefi=55001');
    expect(service.getBedingungUsage).toHaveBeenCalledWith(
      expect.objectContaining({ pruefi: '55001' })
    );
    const shown = [...el.querySelectorAll('[data-testid=texts] > div')].map(text);
    expect(shown).toEqual(['Text: Erster', 'Text: Zweiter']);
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

    it('has no paginator for a single page', async () => {
      await setup(() => of(usage()));
      const el = await open('/bedingung/FV2610/UTILMDS/931');
      expect(el.querySelector('mat-paginator')).toBeNull();
    });
  });
});
