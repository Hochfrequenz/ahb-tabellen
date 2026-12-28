import { Router } from '@angular/router';
import { AhbSearchFormHeaderComponent } from './ahb-search-form-header.component';
import { MockBuilder, MockRender } from 'ng-mocks';
import { ReactiveFormsModule } from '@angular/forms';
import { NEVER, of, throwError } from 'rxjs';
import { PrufidentifikatorenService } from '../../../../core/api';
import { PruefiInputComponent } from '../pruefi-input/pruefi-input.component';

describe('AhbSearchFormHeaderComponent', () => {
  // As the API delivers them: sorted, one entry per Prüfidentifikator and description.
  const list = ['11001', '55001', '55001', '55002'].map(pruefidentifikator => ({
    pruefidentifikator,
    name: 'x',
  }));
  const getPruefis = jest.fn(() => of(list));
  const routerSpy = { navigate: jest.fn() };

  beforeEach(() => {
    routerSpy.navigate.mockClear();
    getPruefis.mockClear();
    return MockBuilder(AhbSearchFormHeaderComponent)
      .keep(PruefiInputComponent)
      .keep(ReactiveFormsModule)
      .mock(PrufidentifikatorenService, {
        getPruefis,
      } as unknown as PrufidentifikatorenService)
      .provide({
        provide: Router,
        useValue: routerSpy,
      });
  });

  it('should render', () => {
    MockRender(AhbSearchFormHeaderComponent, {
      formatVersion: 'FV123',
      pruefi: '123',
    });
  });

  // Regression test for https://github.com/Hochfrequenz/ahb-tabellen/issues/941
  // While a pruefi is displayed, changing to a *different* one (e.g. pasting) must emit the NEW
  // pruefi so the hosting page navigates to it. The previous implementation *also* navigated from
  // here via `navigateToAhb()`, which re-read `headerSearchForm.value` — still the old pruefi at
  // that point, because the FormGroup aggregate lags the child control's `valueChanges`. That
  // stale second navigation ran last and sent the user back to the currently shown pruefi.
  //
  // Asserting the emitted value alone is not enough: the buggy code emitted the new value too. So
  // we also assert the header performs NO navigation of its own — reintroducing any self-navigation
  // (which is what caused #941) makes this test fail.
  it('emits the newly entered pruefi and never navigates itself (#941)', () => {
    const fixture = MockRender(AhbSearchFormHeaderComponent, {
      formatVersion: 'FV2504',
      pruefi: '55001',
    });
    const component = fixture.point.componentInstance;

    const emitted: string[] = [];
    component.pruefiChange.subscribe((value: string) => emitted.push(value));

    // Simulate the value accessor propagating a different pruefi while 55001 is shown.
    component.headerSearchForm.get('pruefi')?.setValue('44043');

    // The host navigates via the output, using the fresh value...
    expect(emitted.at(-1)).toBe('44043');
    expect(emitted).not.toContain('55001');
    // ...and the header itself must not navigate (no stale self-navigation back to 55001).
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  // Regression test for https://github.com/Hochfrequenz/ahb-tabellen/issues/1138
  // In the tight desktop header (search slot min. 29rem) the fields shrink to their minimum width.
  // The format version select must keep room for its longest label ("Oktober 2024": about 110 px
  // of text plus 48 px padding and border), so its minimum is 10.5rem; the Pruefidentifikator
  // field gives up the width (its label is truncated). Jest has no layout engine, so this pins
  // the classes; the rendered widths were measured in a browser (see the PR).
  it('keeps the format version select wide enough for its label in the tight header (#1138)', () => {
    const fixture = MockRender(AhbSearchFormHeaderComponent, {
      formatVersion: 'FV2410',
      pruefi: '55001',
    });
    const element: HTMLElement = fixture.nativeElement;

    const select = element.querySelector('app-format-version-select');
    const pruefi = element.querySelector('app-pruefi-input');

    expect(select?.classList).toContain('lg:min-w-[10.5rem]');
    expect(pruefi?.classList).toContain('lg:min-w-[6.5rem]');
    // With the Prüfidentifikator arrows (#130), 1024-1099 px has room only for stacked arrows.
    expect(pruefi?.classList).toContain('lg:max-[1099px]:min-w-24');
    expect(element.querySelector('button')?.parentElement?.classList).toContain(
      'lg:max-[1099px]:flex-col'
    );
  });

  describe('previous and next Prüfidentifikator (#130)', () => {
    const render = (pruefi: string) => {
      const fixture = MockRender(AhbSearchFormHeaderComponent, { formatVersion: 'FV2504', pruefi });
      const emitted: string[] = [];
      fixture.point.componentInstance.pruefiChange.subscribe(value => emitted.push(value));
      const button = (label: string) =>
        fixture.nativeElement.querySelector(
          `button[aria-label="${label} Prüfidentifikator"]`
        ) as HTMLButtonElement;
      return { emitted, previous: button('Vorheriger'), next: button('Nächster') };
    };

    it('emits the neighbour in the list of the Formatversion', () => {
      const { emitted, previous, next } = render('55001');

      previous.click();
      next.click();

      expect(getPruefis).toHaveBeenCalledWith({ 'format-version': 'FV2504' });
      expect(emitted).toEqual(['11001', '55002']);
    });

    it('goes back to the nearest smaller Prüfidentifikator, not to the first one', () => {
      const { emitted, previous } = render('55002');

      previous.click();

      expect(emitted).toEqual(['55001']);
    });

    it.each([
      ['is still loading', NEVER],
      ['failed to load', throwError(() => new Error('offline'))],
    ])('keeps both buttons inactive while the list %s', (_, response) => {
      getPruefis.mockReturnValueOnce(response);
      const { emitted, previous, next } = render('55001');

      previous.click();
      next.click();

      expect(previous.getAttribute('aria-disabled')).toBe('true');
      expect(next.getAttribute('aria-disabled')).toBe('true');
      expect(emitted).toEqual([]);
    });

    it.each([
      ['11001', 'true', 'false'],
      ['55002', 'false', 'true'],
    ])('does not wrap around at %s', (pruefi, previousDisabled, nextDisabled) => {
      const { emitted, previous, next } = render(pruefi);

      expect(previous.getAttribute('aria-disabled')).toBe(previousDisabled);
      expect(next.getAttribute('aria-disabled')).toBe(nextDisabled);
      // aria-disabled, not disabled: the keyboard focus stays on the button at the end of the list
      expect(previous.disabled || next.disabled).toBe(false);
      (previousDisabled === 'true' ? previous : next).click();
      expect(emitted).toEqual([]);
    });

    it('has nothing to step from while no Prüfidentifikator is shown', () => {
      const { previous, next } = render('');

      expect(previous.getAttribute('aria-disabled')).toBe('true');
      expect(next.getAttribute('aria-disabled')).toBe('true');
    });

    it('goes to the nearest neighbours of a Prüfidentifikator that is not in the list', () => {
      const { emitted, previous, next } = render('44001');

      previous.click();
      expect(emitted).toEqual(['11001']);
      expect(next.getAttribute('aria-disabled')).toBe('false');
    });

    it('offers both buttons as 40 px tap targets', () => {
      const { previous, next } = render('55001');

      for (const button of [previous, next]) {
        expect(button.type).toBe('button');
        expect(button.classList).toContain('h-10');
        expect(button.classList).toContain('w-10');
      }
    });
  });
});
