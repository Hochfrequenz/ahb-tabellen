import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { BehaviorSubject, NEVER, of, Subject, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AhbService, PrufidentifikatorenService } from '../../../../core/api';
import { FormatVersionCacheService } from '../../../search/services/format-version-cache.service';
import { ComparisonTableComponent } from '../../components/comparison-table/comparison-table.component';
import { StickyFilterBarDirective } from '../../../../shared/directives/sticky-filter-bar.directive';
import { ComparisonPageComponent } from './comparison-page.component';

describe('ComparisonPageComponent', () => {
  const navigate = jest.fn();
  const getAhbDiff = jest.fn(() => NEVER);

  const render = (queryParams: Record<string, string> | BehaviorSubject<Record<string, string>>) =>
    MockBuilder(ComparisonPageComponent)
      // the real table, to read its header
      .keep(ComparisonTableComponent)
      .provide({ provide: AhbService, useValue: { getAhbDiff } })
      .provide({ provide: PrufidentifikatorenService, useValue: { getPruefis: () => NEVER } })
      .provide({ provide: FormatVersionCacheService, useValue: { getFormatVersions: () => NEVER } })
      .provide({ provide: BreakpointObserver, useValue: { observe: () => NEVER } })
      .provide({ provide: Router, useValue: { navigate } })
      .provide({
        provide: ActivatedRoute,
        useValue: {
          params: of({ pruefi: '55001' }),
          queryParams: queryParams instanceof BehaviorSubject ? queryParams : of(queryParams),
        },
      })
      .then(() => MockRender(ComparisonPageComponent));

  const prozesseLinks = (root: HTMLElement) =>
    (Array.from(root.querySelectorAll('a')) as HTMLAnchorElement[]).filter(
      a => a.textContent?.trim() === 'Prozesse'
    );

  beforeEach(() => {
    jest.clearAllMocks();
    getAhbDiff.mockImplementation(() => NEVER);
  });

  it.each([
    ['2023-11-01', 'FV2504', 'FV2310', 'FV2504'],
    ['FV2410', '2025-06-06', 'FV2410', 'FV2504'],
    ['2023-11-01', '2024-10-01', 'FV2310', 'FV2410'],
  ])('replaces dates in the URL (%s, %s) by %s and %s', async (fvOld, fvNew, oldFv, newFv) => {
    await render({ 'fv-old': fvOld, 'fv-new': fvNew });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/compare', '55001'], {
      queryParams: { 'fv-old': oldFv, 'fv-new': newFv },
      replaceUrl: true,
    });
    expect(getAhbDiff).not.toHaveBeenCalled();
  });

  it('loads the comparison without a redirect for FV codes', async () => {
    await render({ 'fv-old': 'FV2410', 'fv-new': 'FV2504' });

    expect(navigate).not.toHaveBeenCalled();
    expect(getAhbDiff).toHaveBeenCalledTimes(1);
  });

  it('links the processes of the Prüfidentifikator by exact lookup', async () => {
    const fixture = await render({ 'fv-old': 'FV2504', 'fv-new': 'FV2610' });

    const links = (
      Array.from(fixture.nativeElement.querySelectorAll('a')) as HTMLAnchorElement[]
    ).filter(a => a.textContent?.trim() === 'Prozesse');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe(
      `${environment.makoProzesseBaseUrl}/prozesse?pruefi=55001`
    );
    expect(links[0].target).toBe('_blank');
    expect(links[0].rel).toBe('noopener');
    expect(links[0].getAttribute('aria-label')).toBe('Prozesse mit 55001 in MaKo-Prozesse');
    expect(links[0].title).toBe('Prozesse mit 55001 in MaKo-Prozesse');
  });

  it('renders the Prozesse link while the diff is loading', async () => {
    getAhbDiff.mockImplementation(() => NEVER);
    const fixture = await render({ 'fv-old': 'FV2410', 'fv-new': 'FV2504' });

    expect(prozesseLinks(fixture.nativeElement).length).toBe(1);
  });

  it('ignores the late answer of an earlier selection', async () => {
    const first = new Subject<unknown>();
    const second = new Subject<unknown>();
    getAhbDiff
      .mockImplementationOnce(() => first as never)
      .mockImplementation(() => second as never);
    const queryParams = new BehaviorSubject<Record<string, string>>({
      'fv-old': 'FV2410',
      'fv-new': 'FV2504',
    });
    const fixture = await render(queryParams);
    queryParams.next({ 'fv-old': 'FV2604', 'fv-new': 'FV2610' });
    const diff = (version: string) => ({
      lines: [{ diff_status: 'unchanged', id_path: '1', sort_path: '1' }],
      meta: { versionsnummer_old: version },
    });

    second.next(diff('2.1'));
    first.next(diff('1.0a'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Version: 2.1');
    expect(fixture.nativeElement.textContent).not.toContain('Version: 1.0a');
  });

  it('renders the Prozesse link when the diff failed', async () => {
    getAhbDiff.mockImplementation(() => throwError(() => new Error('boom')));
    const fixture = await render({ 'fv-old': 'FV2410', 'fv-new': 'FV2504' });
    fixture.detectChanges();

    expect(prozesseLinks(fixture.nativeElement).length).toBe(1);
  });

  it('lets the table header follow the height of the filter bar', async () => {
    getAhbDiff.mockImplementation(() => of({ lines: [], meta: {} }) as never);
    const fixture = await render({ 'fv-old': 'FV2410', 'fv-new': 'FV2504' });
    fixture.detectChanges();

    const bar = ngMocks.find(StickyFilterBarDirective).nativeElement as HTMLElement;
    expect(bar.querySelector('button[aria-pressed]')).toBeTruthy();
  });
});
