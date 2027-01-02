import { AhbPageComponent } from './ahb-page.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { AhbMigLinks, AhbService, MigService } from '../../../../core/api';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AhbTableComponent } from '../../components/ahb-table/ahb-table.component';
import { signal, computed } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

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
      .keep(RetryFocusTargetDirective)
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
  const buildWithPruefi = (pruefi: string, formatVersion = 'FV2504') =>
    MockBuilder(AhbPageComponent)
      .keep(AhbTableComponent)
      .keep(RetryFocusTargetDirective)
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
          params: of({ formatVersion, pruefi }),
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
      queryParams: { zeile: null },
      queryParamsHandling: 'merge',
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
          `${environment.makoProzesseBaseUrl}/prozesse?pruefi=55001`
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
          `${environment.makoProzesseBaseUrl}/prozesse?pruefi=55%200%2F1%26x`
        );
      });
    });
  });

  describe('EBDs link to the EBD app', () => {
    const linkOf = (fixture: { nativeElement: HTMLElement }) =>
      Array.from(fixture.nativeElement.querySelectorAll('a')).filter(
        a => (a as HTMLAnchorElement).textContent?.trim() === 'EBDs'
      ) as HTMLAnchorElement[];

    it('is rendered with Formatversion and Prüfidentifikator in the URL', () => {
      return buildWithPruefi('55001', 'FV2610').then(() => {
        const fixture = MockRender(AhbPageComponent);
        const links = linkOf(fixture);
        expect(links.length).toBe(1);
        expect(links[0].getAttribute('href')).toBe(
          `${environment.ebdBaseUrl}/ebd/?formatversion=FV2610&pruefi=55001`
        );
        expect(links[0].target).toBe('_blank');
        expect(links[0].rel).toBe('noopener');
        const label = 'Entscheidungsbäume zu 55001 in Entscheidungsbaumdiagramme anzeigen';
        expect(links[0].getAttribute('aria-label')).toBe(label);
        expect(links[0].title).toBe(label);
      });
    });

    it('sits directly after the Prozesse link', () => {
      return buildWithPruefi('55001', 'FV2610').then(() => {
        const fixture = MockRender(AhbPageComponent);
        const anchors = Array.from(
          fixture.nativeElement.querySelectorAll('a')
        ) as HTMLAnchorElement[];
        const texts = anchors.map(a => a.textContent?.trim());
        expect(texts.indexOf('EBDs')).toBe(texts.indexOf('Prozesse') + 1);
      });
    });

    it.each(['FV2504', 'FV2310'])('is not rendered on %s', formatVersion => {
      return buildWithPruefi('55001', formatVersion).then(() => {
        const fixture = MockRender(AhbPageComponent);
        expect(linkOf(fixture).length).toBe(0);
      });
    });

    it('percent-encodes the Prüfidentifikator', () => {
      return buildWithPruefi('55 0/1&x', 'FV2610').then(() => {
        const fixture = MockRender(AhbPageComponent);
        expect(fixture.point.componentInstance.ebdUrl()).toBe(
          `${environment.ebdBaseUrl}/ebd/?formatversion=FV2610&pruefi=55%200%2F1%26x`
        );
      });
    });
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
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).not.toContain(
      'Prüfen Sie Formatversion'
    );
    expect(mockAhbService.getAhb$Json).toHaveBeenCalledTimes(1);
  });

  it('retries the same table after an error and shows the new result', () => {
    const retry = new Subject();
    mockAhbService.getAhb$Json
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValueOnce(retry);
    const fixture = MockRender(AhbPageComponent);
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Erneut versuchen');
    button.click();
    fixture.detectChanges();

    expect(mockAhbService.getAhb$Json.mock.calls).toEqual([
      [{ 'format-version': 'FV123', pruefi: '123' }],
      [{ 'format-version': 'FV123', pruefi: '123' }],
    ]);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('mat-spinner')).not.toBeNull();

    retry.next({ meta: { pruefidentifikator: '123' }, lines: [] });
    retry.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-ahb-table')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"], mat-spinner')).toBeNull();
  });

  it('keeps the keyboard focus in the results area through a retry', () => {
    const failing = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    const second = new Subject();
    const third = new Subject();
    mockAhbService.getAhb$Json
      .mockImplementationOnce(failing)
      .mockReturnValueOnce(second)
      .mockReturnValueOnce(third);
    const fixture = MockRender(AhbPageComponent);
    const page = fixture.nativeElement as HTMLElement;
    const target = () => page.querySelector('[data-testid="retry-focus"]') as HTMLElement;
    const button = () => page.querySelector('button') as HTMLButtonElement;

    button().focus();
    button().click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(target());
    expect(target().textContent?.trim()).toBe('AHB-Tabelle');

    second.error(new HttpErrorResponse({ status: 500 })); // fails again
    fixture.detectChanges();
    expect(document.activeElement).toBe(target());

    button().click();
    fixture.detectChanges();
    third.next({ meta: { pruefidentifikator: '123' }, lines: [] });
    third.complete();
    fixture.detectChanges();
    expect(document.activeElement).toBe(target());
    expect(page.querySelector('app-ahb-table')).not.toBeNull();
  });

  it('moves the focus also when the click looks like one of the mouse', () => {
    // Some screen readers click like a mouse, with `detail` 1.
    mockAhbService.getAhb$Json.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );
    const fixture = MockRender(AhbPageComponent);
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;

    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    fixture.detectChanges();

    expect(document.activeElement?.getAttribute('data-testid')).toBe('retry-focus');
  });

  it.each([404, 500])(
    'lets screen readers find the retry label only while it has the focus (status %i)',
    status => {
      mockAhbService.getAhb$Json.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status }))
      );
      const fixture = MockRender(AhbPageComponent);
      const target = fixture.nativeElement.querySelector('[data-testid="retry-focus"]');

      expect(target.getAttribute('aria-hidden')).toBe('true');
      target.focus();
      expect(target.hasAttribute('aria-hidden')).toBe(false);
      target.blur();
      expect(target.getAttribute('aria-hidden')).toBe('true');
    }
  );

  // jsdom cannot scroll. A focusable element around the table would take the focus on a click in
  // it, and the arrow keys and Page Down would no longer scroll the table.
  it('has nothing focusable around the AHB table', () => {
    const fixture = MockRender(AhbPageComponent);
    fixture.detectChanges();
    const table = fixture.nativeElement.querySelector('app-ahb-table') as HTMLElement;

    expect(table.closest('[tabindex]')).toBeNull();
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
});
