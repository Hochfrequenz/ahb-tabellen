import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import {
  AhbService,
  FormatVersionsService,
  MigService,
  PrufidentifikatorenService,
} from '../../../../core/api';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { AHB_ROUTES } from '../../ahb.routes';
import { AhbPageComponent } from './ahb-page.component';

@Component({ selector: 'app-header', template: '<ng-content />' })
class ProjectedHeaderComponent {}

describe('AHB page navigation', () => {
  it('keeps the search URL after the version selectors load and on manual navigation', async () => {
    const versions = new Subject<string[]>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'ahb', children: AHB_ROUTES }]),
        {
          provide: AhbService,
          useValue: {
            getAhb$Json: jest.fn(({ pruefi }) =>
              of({ meta: { pruefidentifikator: pruefi }, lines: [] })
            ),
          },
        },
        { provide: FormatVersionsService, useValue: { getFormatVersions: () => versions } },
        {
          provide: PrufidentifikatorenService,
          useValue: { getPruefis: () => of([{ pruefidentifikator: '55003', name: 'x' }]) },
        },
        { provide: MigService, useValue: { getAhbMigLinks: () => of(null) } },
      ],
    });
    TestBed.overrideComponent(AhbPageComponent, {
      remove: { imports: [HeaderComponent] },
      add: { imports: [ProjectedHeaderComponent] },
    });

    const initialUrl = '/ahb/FV2310/55001?query=foo&zeile=UNH%3E#frag';
    const router = TestBed.inject(Router);
    const navigations: string[] = [];
    router.events.subscribe(event => {
      if (event instanceof NavigationStart) navigations.push(event.url);
    });
    const harness = await RouterTestingHarness.create(initialUrl);

    versions.next(['FV2310', 'FV2404']);
    versions.complete();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(navigations).toEqual([initialUrl]);
    expect(router.url).toBe(initialUrl);

    const select = harness.routeNativeElement?.querySelector('app-format-version-select select');
    expect(select).toBeInstanceOf(HTMLSelectElement);
    (select as HTMLSelectElement).value = 'FV2404';
    select?.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    expect(router.url).toBe('/ahb/FV2404/55001?query=foo');

    const input = harness.routeNativeElement?.querySelector('app-pruefi-input input');
    expect(input).toBeInstanceOf(HTMLInputElement);
    (input as HTMLInputElement).value = '55002';
    input?.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    expect(router.url).toBe('/ahb/FV2404/55002?query=foo');
    expect(navigations).toEqual([
      initialUrl,
      '/ahb/FV2404/55001?query=foo',
      '/ahb/FV2404/55002?query=foo',
    ]);

    // The arrows next to the input keep Formatversion and query as well (#130).
    harness.detectChanges();
    harness.routeNativeElement
      ?.querySelector<HTMLButtonElement>('button[aria-label="Nächster Prüfidentifikator"]')
      ?.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/ahb/FV2404/55003?query=foo');
  });

  it.each([
    ['BGM%3E', false],
    ['NOPE%3E', true],
    ['', false],
  ])('says so if the linked line is not in the table (zeile=%s)', async (zeile, missing) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'ahb', children: AHB_ROUTES }]),
        {
          provide: AhbService,
          useValue: {
            getAhb$Json: () =>
              of({
                meta: { pruefidentifikator: '55001' },
                lines: [{ ahb_expression: '', conditions: '', id_path: 'BGM>' }],
              }),
          },
        },
        { provide: FormatVersionsService, useValue: { getFormatVersions: () => of([]) } },
        { provide: PrufidentifikatorenService, useValue: { getPruefis: () => of([]) } },
        { provide: MigService, useValue: { getAhbMigLinks: () => of(null) } },
      ],
    });
    TestBed.overrideComponent(AhbPageComponent, {
      remove: { imports: [HeaderComponent] },
      add: { imports: [ProjectedHeaderComponent] },
    });

    const harness = await RouterTestingHarness.create(`/ahb/FV2310/55001?zeile=${zeile}`);
    await harness.fixture.whenStable();

    const text = harness.routeNativeElement?.textContent;
    expect(text?.includes('Die verlinkte Zeile gibt es in dieser Tabelle nicht.')).toBe(missing);
    const marked = harness.routeNativeElement?.querySelectorAll('tr[aria-current]');
    expect(marked?.length).toBe(zeile === 'BGM%3E' ? 1 : 0);
  });
});
