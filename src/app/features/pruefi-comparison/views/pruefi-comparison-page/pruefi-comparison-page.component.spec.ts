import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MockBuilder, MockRender } from 'ng-mocks';
import { NEVER, of } from 'rxjs';
import { AhbService, PrufidentifikatorenService } from '../../../../core/api';
import { PruefiComparisonPageComponent } from './pruefi-comparison-page.component';

describe('PruefiComparisonPageComponent', () => {
  const navigate = jest.fn();
  const getPruefiDiff = jest.fn(() => NEVER);

  const render = (queryParams: Record<string, string>) =>
    MockBuilder(PruefiComparisonPageComponent)
      .provide({ provide: AhbService, useValue: { getPruefiDiff } })
      .provide({ provide: PrufidentifikatorenService, useValue: { getPruefis: () => NEVER } })
      .provide({ provide: BreakpointObserver, useValue: { observe: () => NEVER } })
      .provide({ provide: Router, useValue: { navigate } })
      .provide({
        provide: ActivatedRoute,
        useValue: {
          params: of({ pruefiOld: '55001', pruefiNew: '55002' }),
          queryParams: of(queryParams),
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

  it('loads the comparison without a redirect for an FV code', async () => {
    await render({ 'format-version': 'FV2504' });

    expect(navigate).not.toHaveBeenCalled();
    expect(getPruefiDiff).toHaveBeenCalledTimes(1);
  });
});
