import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { BehaviorSubject, NEVER, of, Subject } from 'rxjs';
import { AhbService, PrufidentifikatorenService } from '../../../../core/api';
import { ComparisonTableComponent } from '../../../comparison/components/comparison-table/comparison-table.component';
import { StickyFilterBarDirective } from '../../../../shared/directives/sticky-filter-bar.directive';
import { PruefiComparisonPageComponent } from './pruefi-comparison-page.component';

describe('PruefiComparisonPageComponent', () => {
  const navigate = jest.fn();
  const getPruefiDiff = jest.fn(() => NEVER);

  const render = (queryParams: Record<string, string> | BehaviorSubject<Record<string, string>>) =>
    MockBuilder(PruefiComparisonPageComponent)
      // the real table, to read its header
      .keep(ComparisonTableComponent)
      .provide({ provide: AhbService, useValue: { getPruefiDiff } })
      .provide({ provide: PrufidentifikatorenService, useValue: { getPruefis: () => NEVER } })
      .provide({ provide: BreakpointObserver, useValue: { observe: () => NEVER } })
      .provide({ provide: Router, useValue: { navigate } })
      .provide({
        provide: ActivatedRoute,
        useValue: {
          params: of({ pruefiOld: '55001', pruefiNew: '55002' }),
          queryParams: queryParams instanceof BehaviorSubject ? queryParams : of(queryParams),
        },
      })
      .then(() => MockRender(PruefiComparisonPageComponent));

  beforeEach(() => jest.clearAllMocks());

  it('replaces a date in the URL by its format version', async () => {
    await render({ 'format-version': '2023-11-01' });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/compare-pruefis', '55001', '55002'], {
      queryParams: { 'format-version': 'FV2310' },
      replaceUrl: true,
    });
    expect(getPruefiDiff).not.toHaveBeenCalled();
  });

  it('shows the AHB versions, and ignores the late answer of an earlier selection', async () => {
    const first = new Subject<unknown>();
    const second = new Subject<unknown>();
    getPruefiDiff
      .mockImplementationOnce(() => first as never)
      .mockImplementationOnce(() => second as never);
    const queryParams = new BehaviorSubject<Record<string, string>>({ 'format-version': 'FV2504' });
    const fixture = await render(queryParams);
    queryParams.next({ 'format-version': 'FV2604' });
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

  it('loads the comparison without a redirect for an FV code', async () => {
    await render({ 'format-version': 'FV2504' });

    expect(navigate).not.toHaveBeenCalled();
    expect(getPruefiDiff).toHaveBeenCalledTimes(1);
  });

  it('lets the table header follow the height of the filter bar', async () => {
    getPruefiDiff.mockImplementation(() => of({ lines: [], meta: {} }) as never);
    const fixture = await render({ 'format-version': 'FV2504' });
    fixture.detectChanges();

    const bar = ngMocks.find(StickyFilterBarDirective).nativeElement as HTMLElement;
    expect(bar.querySelector('button[aria-pressed]')).toBeTruthy();
  });
});
