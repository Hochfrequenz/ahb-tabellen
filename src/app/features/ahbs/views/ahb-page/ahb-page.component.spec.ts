import { AhbPageComponent } from './ahb-page.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import {
  AhbMigLinks,
  AhbService,
  FormatVersionsService,
  MigService,
  PrufidentifikatorenService,
} from '../../../../core/api';
import { ActivatedRoute, NavigationStart, provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AhbTableComponent } from '../../components/ahb-table/ahb-table.component';
import { Component, signal, computed } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { AHB_ROUTES } from '../../ahb.routes';

describe('AhbPageComponent', () => {
  let mockRouter: { navigate: jest.Mock };
  let mockAhbService: { getAhb$Json: jest.Mock };
  let mockMigService: { getAhbMigLinks: jest.Mock };
  const migLinks: AhbMigLinks = {
    mig: {
      formatVersion: 'FV123',
      format: 'MSCONS',
      versionsnummer: '2.5',
      gueltigVon: null,
      gueltigBis: null,
    },
    links: [],
  };

  beforeEach(() => {
    mockRouter = { navigate: jest.fn() };
    mockMigService = { getAhbMigLinks: jest.fn(() => of(migLinks)) };
    mockAhbService = {
      getAhb$Json: jest.fn(params =>
        of({
          meta: {
            pruefidentifikator: params.pruefi,
            description: '',
            direction: '',
            maus_version: '',
          },
          lines: [],
        })
      ),
    };

    return MockBuilder(AhbPageComponent)
      .keep(AhbTableComponent)
      .provide({
        provide: AhbTableComponent,
        useValue: {
          markIndex: signal(0),
          markElements: computed(() => [] as HTMLElement[]),
          nextResult: () => {},
          previousResult: () => {},
          resetMarkIndex: () => {},
        },
      })
      .provide({
        provide: AhbService,
        useValue: mockAhbService,
      })
      .provide({
        provide: MigService,
        useValue: mockMigService,
      })
      .provide({
        provide: ActivatedRoute,
        useValue: {
          queryParams: of({}),
          params: of({ formatVersion: 'FV123', pruefi: '123' }),
        },
      })
      .provide({
        provide: Router,
        useValue: mockRouter,
      });
  });

  // Reconfigures the testing module so the route resolves to the given Prüfidentifikator.
  const buildWithPruefi = (pruefi: string) =>
    MockBuilder(AhbPageComponent)
      .keep(AhbTableComponent)
      .provide({
        provide: AhbTableComponent,
        useValue: {
          markIndex: signal(0),
          markElements: computed(() => [] as HTMLElement[]),
          nextResult: () => {},
          previousResult: () => {},
          resetMarkIndex: () => {},
        },
      })
      .provide({
        provide: AhbService,
        useValue: mockAhbService,
      })
      .provide({
        provide: MigService,
        useValue: mockMigService,
      })
      .provide({
        provide: ActivatedRoute,
        useValue: {
          queryParams: of({}),
          params: of({ formatVersion: 'FV2504', pruefi }),
        },
      })
      .provide({
        provide: Router,
        useValue: mockRouter,
      });

  it('loads the MIG links of the Prüfi', () => {
    const fixture = MockRender(AhbPageComponent);
    expect(mockMigService.getAhbMigLinks).toHaveBeenCalledWith({
      'format-version': 'FV123',
      pruefi: '123',
    });
    expect(fixture.point.componentInstance.migLinks()).toBe(migLinks);
  });

  it('does not ask for MIG links with the MIG view off', () => {
    const original = environment.enableMigView;
    environment.enableMigView = false;
    try {
      const fixture = MockRender(AhbPageComponent);
      expect(mockMigService.getAhbMigLinks).not.toHaveBeenCalled();
      expect(fixture.point.componentInstance.migLinks()).toBeNull();
    } finally {
      environment.enableMigView = original;
    }
  });

  it('shows no MIG column when the MIG links cannot be loaded', () => {
    mockMigService.getAhbMigLinks.mockReturnValue(throwError(() => new Error('404')));
    const fixture = MockRender(AhbPageComponent);
    expect(fixture.point.componentInstance.migLinks()).toBeNull();
  });

  it('should render', () => {
    const fixture = MockRender(AhbPageComponent, {
      formatVersion: 'FV123',
      pruefi: '123',
    });
    const html = ngMocks.formatHtml(fixture);
    expect(html).toContain('<app-header');
    expect(html).toContain('Anwendungshandbuch 123');
  });

  it.each([400, 500, 0])('shows an error after an AHB request fails with status %s', status => {
    const response = new Subject();
    mockAhbService.getAhb$Json.mockReturnValue(response);
    const fixture = MockRender(AhbPageComponent);
    expect(fixture.nativeElement.querySelector('mat-spinner')).not.toBeNull();

    response.error(new HttpErrorResponse({ status }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Die AHB-Tabelle konnte nicht geladen werden.'
    );
    expect(
      fixture.nativeElement.querySelector('mat-spinner, app-ahb-table, app-fallback-page')
    ).toBeNull();
    expect(mockAhbService.getAhb$Json).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing fallback for a missing AHB', () => {
    mockAhbService.getAhb$Json.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 }))
    );
    const fixture = MockRender(AhbPageComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-fallback-page')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('mat-spinner, app-ahb-table')).toBeNull();
  });

  it('should refresh table and redirect URL upon formatversion change', () => {
    const fixture = MockRender(AhbPageComponent, {
      formatVersion: 'FV2304',
      pruefi: '123',
    });
    const component = fixture.point.componentInstance;
    const router = ngMocks.findInstance(Router);

    const navigateSpy = jest.spyOn(router, 'navigate');

    component.onFormatVersionChange('FV2410');

    expect(navigateSpy).toHaveBeenCalledWith(['/ahb', 'FV2410', '123'], {
      queryParamsHandling: 'preserve',
    });
  });

  it.each(['44096', '44097'])(
    'should show the DVGW fallback for TSIMSG Prüfidentifikator %s without fetching AHB data',
    pruefi => {
      return buildWithPruefi(pruefi).then(() => {
        const fixture = MockRender(AhbPageComponent);
        const component = fixture.point.componentInstance;

        expect(component.isDvgwPruefi()).toBe(true);
        expect(mockAhbService.getAhb$Json).not.toHaveBeenCalled();

        const html = ngMocks.formatHtml(fixture);
        expect(html).toContain('app-dvgw-fallback-page');
      });
    }
  );

  it('should render a regular Gas Prüfidentifikator (44001) normally instead of the DVGW fallback', () => {
    return buildWithPruefi('44001').then(() => {
      const fixture = MockRender(AhbPageComponent);
      const component = fixture.point.componentInstance;

      expect(component.isDvgwPruefi()).toBe(false);
      expect(mockAhbService.getAhb$Json).toHaveBeenCalledWith({
        'format-version': 'FV2504',
        pruefi: '44001',
      });

      const html = ngMocks.formatHtml(fixture);
      expect(html).not.toContain('app-dvgw-fallback-page');
    });
  });
  describe('Prozesse link to MaKo-Prozesse', () => {
    const linkOf = (fixture: { nativeElement: HTMLElement }) =>
      Array.from(fixture.nativeElement.querySelectorAll('a')).filter(
        a => (a as HTMLAnchorElement).textContent?.trim() === 'Prozesse'
      ) as HTMLAnchorElement[];

    it('is rendered with the Prüfidentifikator in the URL', () => {
      return buildWithPruefi('55001').then(() => {
        const fixture = MockRender(AhbPageComponent);
        const links = linkOf(fixture);
        expect(links.length).toBe(1);
        expect(links[0].getAttribute('href')).toBe(
          `${environment.makoProzesseBaseUrl}/prozesse?q=55001`
        );
        expect(links[0].target).toBe('_blank');
        expect(links[0].rel).toBe('noopener');
        expect(links[0].getAttribute('aria-label')).toBe('Prozesse mit 55001 in MaKo-Prozesse');
        expect(links[0].title).toBe('Prozesse mit 55001 in MaKo-Prozesse');
      });
    });

    it('percent-encodes the Prüfidentifikator', () => {
      return buildWithPruefi('55 0/1&x').then(() => {
        const fixture = MockRender(AhbPageComponent);
        expect(fixture.point.componentInstance.makoProzesseUrl()).toBe(
          `${environment.makoProzesseBaseUrl}/prozesse?q=55%200%2F1%26x`
        );
      });
    });
  });
});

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
        { provide: PrufidentifikatorenService, useValue: { getPruefis: () => of([]) } },
        { provide: MigService, useValue: { getAhbMigLinks: () => of(null) } },
      ],
    });
    TestBed.overrideComponent(AhbPageComponent, {
      remove: { imports: [HeaderComponent] },
      add: { imports: [ProjectedHeaderComponent] },
    });

    const initialUrl = '/ahb/FV2310/55001?query=foo';
    const harness = await RouterTestingHarness.create(initialUrl);
    const router = TestBed.inject(Router);
    const navigations: string[] = [];
    router.events.subscribe(event => {
      if (event instanceof NavigationStart) navigations.push(event.url);
    });

    versions.next(['FV2310', 'FV2404']);
    versions.complete();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(navigations).toEqual([]);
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
    expect(navigations).toEqual(['/ahb/FV2404/55001?query=foo', '/ahb/FV2404/55002?query=foo']);
  });
});
