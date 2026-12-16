import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { PrufidentifikatorenService } from '../../../../core/api';
import { FormatVersionCacheService } from '../../../search/services/format-version-cache.service';
import { PruefiComparisonSearchFormHeaderComponent } from './pruefi-comparison-search-form-header.component';

describe('PruefiComparisonSearchFormHeaderComponent: late responses (issue #1165)', () => {
  let fixture: ComponentFixture<PruefiComparisonSearchFormHeaderComponent>;
  const pruefis = ['11001', '11002', '11003'].map(p => ({ pruefidentifikator: p, name: p }));
  const getPruefis = jest.fn();
  const navigate = jest.fn();

  const typePruefi = (index: 0 | 1, value: string) => {
    const input = fixture.nativeElement.querySelectorAll('#pruefi-input')[index];
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    navigate.mockReset();
    getPruefis.mockReset().mockReturnValue(of(pruefis));
    TestBed.configureTestingModule({
      imports: [PruefiComparisonSearchFormHeaderComponent, NoopAnimationsModule],
      providers: [
        {
          provide: FormatVersionCacheService,
          useValue: { getFormatVersions: () => of(['FV2504', 'FV2510']) },
        },
        { provide: PrufidentifikatorenService, useValue: { getPruefis } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    fixture = TestBed.createComponent(PruefiComparisonSearchFormHeaderComponent);
    fixture.componentRef.setInput('formatVersion', 'FV2510');
    fixture.componentRef.setInput('pruefiOld', '11001');
    fixture.detectChanges();
  });

  it('only navigates to the last entered pruefi when validations overlap', () => {
    const first$ = new Subject<typeof pruefis>();
    const second$ = new Subject<typeof pruefis>();
    getPruefis.mockReturnValue(first$);
    typePruefi(1, '11002');
    getPruefis.mockReturnValue(second$);
    typePruefi(1, '11003');

    second$.next(pruefis);
    second$.complete();
    first$.next(pruefis);
    first$.complete();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/compare-pruefis', '11001', '11003'], {
      queryParams: { 'format-version': 'FV2510' },
    });
  });

  it('drops a running validation when the pruefi becomes incomplete', () => {
    const response$ = new Subject<typeof pruefis>();
    getPruefis.mockReturnValue(response$);
    typePruefi(1, '11002');
    expect(fixture.componentInstance.isValidating()).toBe(true);
    typePruefi(1, '1100');
    expect(fixture.componentInstance.isValidating()).toBe(false);

    response$.next(pruefis);
    response$.complete();

    expect(navigate).not.toHaveBeenCalled();
  });
});
