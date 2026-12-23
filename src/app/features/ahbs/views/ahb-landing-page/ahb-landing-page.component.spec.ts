import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MockBuilder, MockRender } from 'ng-mocks';
import { Subject, of } from 'rxjs';
import { FormatVersionsService, PrufidentifikatorenService } from '../../../../core/api';
import { AhbSearchFormHeaderComponent } from '../../components/ahb-search-form-header/ahb-search-form-header.component';
import { FormatVersionSelectComponent } from '../../components/format-version-select/format-version-select.component';
import { PruefiInputComponent } from '../../components/pruefi-input/pruefi-input.component';
import { AhbLandingPageComponent } from './ahb-landing-page.component';

describe('AhbLandingPageComponent: pruefi typed before the format version is known (issue #1165)', () => {
  let versions$: Subject<string[]>;
  const navigate = jest.fn();

  beforeEach(() => {
    versions$ = new Subject();
    navigate.mockReset();
    return MockBuilder(AhbLandingPageComponent)
      .keep(FormsModule)
      .keep(ReactiveFormsModule)
      .keep(AhbSearchFormHeaderComponent)
      .keep(FormatVersionSelectComponent)
      .keep(PruefiInputComponent)
      .mock(FormatVersionsService, {
        getFormatVersions: () => versions$,
      } as unknown as FormatVersionsService)
      .mock(PrufidentifikatorenService, {
        getPruefis: () => of([]),
      } as unknown as PrufidentifikatorenService)
      .provide({ provide: Router, useValue: { navigate } });
  });

  const render = () => {
    const fixture = MockRender(AhbLandingPageComponent);
    const inputs = fixture.nativeElement.querySelectorAll('app-pruefi-input input');
    expect(inputs.length).toBe(2); // desktop and mobile header exist at the same time
    const type = (value: string) => {
      inputs[0].value = value;
      inputs[0].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const versionsArrive = () => {
      versions$.next(['FV2504', 'FV2510']);
      fixture.detectChanges();
    };
    return { type, versionsArrive };
  };

  it('navigates once when the version arrives', () => {
    const { type, versionsArrive } = render();
    type('11001');
    expect(navigate).not.toHaveBeenCalled();

    versionsArrive();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/ahb', expect.stringMatching(/^FV\d{4}$/), '11001']);
  });

  it('does not navigate when the pruefi is incomplete again', () => {
    const { type, versionsArrive } = render();
    type('11001');
    type('1100');
    versionsArrive();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not navigate when nothing was typed', () => {
    render().versionsArrive();

    expect(navigate).not.toHaveBeenCalled();
  });
});
