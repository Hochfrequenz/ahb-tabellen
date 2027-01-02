import { PruefiInputComponent } from './pruefi-input.component';
import { MockBuilder, MockRender } from 'ng-mocks';
import { Subject } from 'rxjs';
import { PrufidentifikatorenService } from '../../../../core/api';

describe('PruefiInputComponent', () => {
  beforeEach(() => MockBuilder(PruefiInputComponent));

  it('gives every instance its own ids and ties label and list to its own input', () => {
    const render = () => {
      const fixture = MockRender(PruefiInputComponent, { formatVersion: null });
      const element: HTMLElement = fixture.nativeElement;
      return {
        input: element.querySelector('input') as HTMLInputElement,
        label: element.querySelector('label') as HTMLLabelElement,
        list: element.querySelector('datalist') as HTMLDataListElement,
      };
    };
    const first = render();
    const second = render();

    for (const { input, label, list } of [first, second]) {
      expect(input.id).toBeTruthy();
      expect(label.htmlFor).toBe(input.id);
      expect(list.id).toBeTruthy();
      expect(input.getAttribute('list')).toBe(list.id);
    }
    expect(first.input.id).not.toBe(second.input.id);
    expect(first.list.id).not.toBe(second.list.id);
  });

  it('keeps the label on one line at every width (truncate without an lg: prefix)', () => {
    const fixture = MockRender(PruefiInputComponent, {
      formatVersion: null,
    });
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    expect(label.classList.contains('truncate')).toBe(true);
    expect(label.classList.contains('max-w-[calc(100%-0.75rem)]')).toBe(true);
    // No breakpoint-prefixed or wrap-overriding class may apply to the label below lg.
    const classes = Array.from(label.classList);
    expect(classes.filter(c => c.includes(':'))).toEqual([]);
    expect(classes).not.toContain('whitespace-normal');
    expect(classes).not.toContain('whitespace-pre-wrap');
    expect(classes).not.toContain('break-words');
  });

  describe('onInputChange', () => {
    it('filters suggestions with * as a case-insensitive wildcard', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;
      const suggestions: string[][] = [];
      const subscription = component.pruefis$.subscribe(values => suggestions.push(values));

      component['allPruefis$'].next([
        { pruefidentifikator: '11001', name: 'Änderung der Stammdaten TR Hinweis' },
        { pruefidentifikator: '11002', name: 'Änderung ohne Ergebnis' },
        { pruefidentifikator: '11003', name: 'Keine Änderung der TR-Stammdaten' },
      ]);
      component.onInputChange({ target: { value: 'änderung*tr' } } as unknown as Event);

      expect(suggestions.at(-1)).toEqual(['11001 - Änderung der Stammdaten TR Hinweis']);
      subscription.unsubscribe();
    });

    it('treats regex metacharacters in a wildcard term as literals (no injection)', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;
      const suggestions: string[][] = [];
      const subscription = component.pruefis$.subscribe(values => suggestions.push(values));

      component['allPruefis$'].next([
        { pruefidentifikator: '11001', name: 'A.C item' },
        { pruefidentifikator: '11002', name: 'AXC item' },
      ]);
      // The '.' between the wildcard segments must match a literal dot, not any char.
      component.onInputChange({ target: { value: 'a.c*item' } } as unknown as Event);

      expect(suggestions.at(-1)).toEqual(['11001 - A.C item']);
      subscription.unsubscribe();
    });

    it('matches all suggestions when the term is a lone wildcard', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;
      const suggestions: string[][] = [];
      const subscription = component.pruefis$.subscribe(values => suggestions.push(values));

      component['allPruefis$'].next([
        { pruefidentifikator: '11001', name: 'Alpha' },
        { pruefidentifikator: '11002', name: 'Beta' },
      ]);
      component.onInputChange({ target: { value: '*' } } as unknown as Event);

      expect(suggestions.at(-1)).toEqual(['11001 - Alpha', '11002 - Beta']);
      subscription.unsubscribe();
    });

    it('uses substring matching (not anchored) when no wildcard is present', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;
      const suggestions: string[][] = [];
      const subscription = component.pruefis$.subscribe(values => suggestions.push(values));

      component['allPruefis$'].next([
        { pruefidentifikator: '11001', name: 'Keine Änderung der TR-Stammdaten' },
        { pruefidentifikator: '11002', name: 'Nur Ergebnis' },
      ]);
      component.onInputChange({ target: { value: 'änderung' } } as unknown as Event);

      expect(suggestions.at(-1)).toEqual(['11001 - Keine Änderung der TR-Stammdaten']);
      subscription.unsubscribe();
    });

    it('should call onChange with 5-digit input', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;

      // Register the onChange callback (mimics ControlValueAccessor registration)
      const onChangeSpy = jest.fn();
      component.registerOnChange(onChangeSpy);

      // Simulate typing "12345"
      const mockEvent = {
        target: { value: '12345' },
      } as unknown as Event;

      component.onInputChange(mockEvent);

      expect(onChangeSpy).toHaveBeenCalledWith('12345');
    });

    it('should call onChange when selecting from dropdown (format with name)', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;

      const onChangeSpy = jest.fn();
      component.registerOnChange(onChangeSpy);

      // Simulate selecting from dropdown: "12345 - Some Description"
      const mockEvent = {
        target: { value: '12345 - Some Description' },
      } as unknown as Event;

      component.onInputChange(mockEvent);

      expect(onChangeSpy).toHaveBeenCalledWith('12345');
    });

    it('should NOT call onChange with less than 5 digits', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;

      const onChangeSpy = jest.fn();
      component.registerOnChange(onChangeSpy);

      // Simulate typing "1234" (4 digits)
      const mockEvent = {
        target: { value: '1234' },
      } as unknown as Event;

      component.onInputChange(mockEvent);

      // Should be called with null for invalid input
      expect(onChangeSpy).toHaveBeenCalledWith(null);
    });

    it('should call onChange with first 5 digits when more than 5 digits entered', () => {
      const fixture = MockRender(PruefiInputComponent, {
        formatVersion: null,
      });
      const component = fixture.point.componentInstance;

      const onChangeSpy = jest.fn();
      component.registerOnChange(onChangeSpy);

      // Simulate typing "123456" (6 digits)
      const mockEvent = {
        target: { value: '123456' },
      } as unknown as Event;

      component.onInputChange(mockEvent);

      expect(onChangeSpy).toHaveBeenCalledWith('12345');
    });
  });

  describe('while the Prüfi list is loading (issue #986)', () => {
    const response$ = new Subject<{ pruefidentifikator: string; name: string }[]>();
    beforeEach(() =>
      MockBuilder(PruefiInputComponent).mock(PrufidentifikatorenService, {
        getPruefis: jest.fn().mockReturnValue(response$),
      } as unknown as PrufidentifikatorenService)
    );

    it('keeps the input enabled and keeps what the user typed when the list arrives', () => {
      const fixture = MockRender(PruefiInputComponent, { formatVersion: 'FV2504' });
      const component = fixture.point.componentInstance;
      const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

      expect(component.control.disabled).toBe(false);
      expect(input.disabled).toBe(false);

      input.value = '110';
      input.dispatchEvent(new Event('input'));
      response$.next([{ pruefidentifikator: '11001', name: 'Alpha' }]);
      response$.complete();
      fixture.detectChanges();

      expect(input.disabled).toBe(false);
      expect(input.value).toBe('110');
    });
  });

  describe('when the format version changes while a list is loading (issue #1165)', () => {
    const responses: Record<string, Subject<{ pruefidentifikator: string; name: string }[]>> = {
      FV2504: new Subject(),
      FV2510: new Subject(),
    };
    beforeEach(() =>
      MockBuilder(PruefiInputComponent).mock(PrufidentifikatorenService, {
        getPruefis: jest.fn((params: { 'format-version': string }) => {
          return responses[params['format-version']];
        }),
      } as unknown as PrufidentifikatorenService)
    );

    it('ignores the late list of the previous version', () => {
      const fixture = MockRender(PruefiInputComponent, { formatVersion: 'FV2504' });
      const suggestions: string[][] = [];
      const subscription = fixture.point.componentInstance.pruefis$.subscribe(values =>
        suggestions.push(values)
      );

      responses['FV2504'].next([{ pruefidentifikator: '11001', name: 'Old' }]);
      expect(suggestions.at(-1)).toEqual(['11001 - Old']);

      fixture.componentInstance.formatVersion = 'FV2510';
      fixture.detectChanges();
      expect(suggestions.at(-1)).toEqual([]);

      responses['FV2510'].next([{ pruefidentifikator: '11002', name: 'New' }]);
      responses['FV2504'].next([{ pruefidentifikator: '11001', name: 'Old' }]);

      expect(suggestions.at(-1)).toEqual(['11002 - New']);
      subscription.unsubscribe();
    });
  });

  describe('when the Prüfi list cannot be loaded (issue #1236)', () => {
    type List = { pruefidentifikator: string; name: string }[];
    let responses: Subject<List>[];
    let versions: string[];
    beforeEach(() => {
      responses = [];
      versions = [];
      return MockBuilder(PruefiInputComponent).mock(PrufidentifikatorenService, {
        getPruefis: jest.fn((params: { 'format-version': string }) => {
          versions.push(params['format-version']);
          responses.push(new Subject<List>());
          return responses.at(-1);
        }),
      } as unknown as PrufidentifikatorenService);
    });

    const render = () => {
      const fixture = MockRender(PruefiInputComponent, { formatVersion: 'FV2504' });
      const element = fixture.nativeElement as HTMLElement;
      return {
        fixture,
        component: fixture.point.componentInstance,
        input: element.querySelector('input') as HTMLInputElement,
        status: () => element.querySelector('[role="status"]')?.textContent?.trim(),
        button: () => element.querySelector('button'),
        options: () => Array.from(element.querySelectorAll('option')).map(o => o.value),
      };
    };
    const fail = (fixture: { detectChanges(): void }, index: number) => {
      responses[index].error(new Error('500'));
      fixture.detectChanges();
    };

    it('says so, in a live region that is there before the failure', () => {
      const { fixture, status, button } = render();
      expect(status()).toBe('');
      expect(button()).toBeNull();

      fail(fixture, 0);

      expect(status()).toBe('Liste der Prüfidentifikatoren nicht geladen.');
      expect(button()?.textContent?.trim()).toBe('Erneut versuchen');
    });

    it('loads the list again on retry, then removes the message and focuses the input', () => {
      const { fixture, component, input, status, button, options } = render();
      document.body.appendChild(fixture.nativeElement);
      fail(fixture, 0);
      button()!.focus();
      button()!.click();
      fixture.detectChanges();

      expect(versions).toEqual(['FV2504', 'FV2504']);
      expect(status()).toBe('Liste der Prüfidentifikatoren wird geladen …');
      // stays focusable while loading, and a second click starts nothing
      expect(document.activeElement).toBe(button());
      button()!.click();
      expect(responses).toHaveLength(2);

      responses[1].next([{ pruefidentifikator: '11001', name: 'Alpha' }]);
      fixture.detectChanges();

      expect(status()).toBe('');
      expect(button()).toBeNull();
      expect(options()).toEqual(['11001 - Alpha']);
      expect(component.pruefidentifikatoren()).toEqual(['11001']);
      expect(document.activeElement).toBe(input);
      fixture.nativeElement.remove();
    });

    it('leaves the focus where the user moved it during the retry', () => {
      const { fixture, input, button } = render();
      fail(fixture, 0);
      button()!.click();
      responses[1].next([]);
      fixture.detectChanges();
      expect(document.activeElement).not.toBe(input);
    });

    it('says it again when the retry fails too', () => {
      const { fixture, status, button } = render();
      fail(fixture, 0);
      button()!.click();
      fail(fixture, 1);

      expect(status()).toBe('Liste der Prüfidentifikatoren nicht geladen.');
      button()!.click();
      expect(responses).toHaveLength(3);
    });

    it('takes an empty list for an answer, not for a failure', () => {
      const { fixture, status, button } = render();
      responses[0].next([]);
      fixture.detectChanges();
      expect(status()).toBe('');
      expect(button()).toBeNull();
    });

    it('drops the message and ignores the old retry when the Formatversion changes', () => {
      const { fixture, status, button, options } = render();
      fail(fixture, 0);
      button()!.click();

      fixture.componentInstance.formatVersion = 'FV2510';
      fixture.detectChanges();
      expect(status()).toBe('');
      expect(button()).toBeNull();

      responses[2].next([{ pruefidentifikator: '11002', name: 'New' }]);
      responses[1].next([{ pruefidentifikator: '11001', name: 'Old' }]);
      responses[1].error(new Error('late'));
      fixture.detectChanges();

      expect(options()).toEqual(['11002 - New']);
      expect(status()).toBe('');
    });

    it('still takes a Prüfidentifikator typed by hand', () => {
      const { fixture, component, input } = render();
      const onChange = jest.fn();
      component.registerOnChange(onChange);
      fail(fixture, 0);

      input.value = '55001';
      input.dispatchEvent(new Event('input'));

      expect(onChange).toHaveBeenCalledWith('55001');
    });

    it('loads again in every failed field of the Formatversion after one retry', () => {
      // the Prüfi comparison has two fields, the header a second one for phones
      const first = render();
      const second = MockRender(PruefiInputComponent, { formatVersion: 'FV2504' });
      fail(first.fixture, 0);
      fail(second, 1);

      first.button()!.click();
      expect(responses).toHaveLength(4);
      responses[2].next([]);
      responses[3].next([]);
      second.detectChanges();

      expect((second.nativeElement as HTMLElement).querySelector('button')).toBeNull();
    });

    it('gives each instance its own suggestion list', () => {
      // the header renders the field twice (desktop and phone): a shared id would make the
      // second input show the suggestions of the first, also after its own retry
      const first = render();
      const second = MockRender(PruefiInputComponent, { formatVersion: 'FV2504' });
      const id = (second.nativeElement as HTMLElement).querySelector('input')!.getAttribute('list');
      expect((second.nativeElement as HTMLElement).querySelector('datalist')!.id).toBe(id);
      expect(id).not.toBe(first.input.getAttribute('list'));
    });
  });
});
