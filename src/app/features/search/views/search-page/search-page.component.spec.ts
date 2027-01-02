import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Subject } from 'rxjs';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { SearchPageComponent } from './search-page.component';
import { SearchExport, SearchResults, SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

describe('SearchPageComponent', () => {
  let searchResults$: BehaviorSubject<SearchResults>;
  let loading$: BehaviorSubject<boolean>;
  let error$: BehaviorSubject<string | null>;
  const retry = jest.fn();
  const exportResults = jest.fn();

  beforeEach(async () => {
    searchResults$ = new BehaviorSubject<SearchResults>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 25,
      q: 'abc',
    });
    loading$ = new BehaviorSubject(false);
    error$ = new BehaviorSubject<string | null>(null);
    retry.mockClear();
    await MockBuilder(SearchPageComponent)
      .keep(RetryFocusTargetDirective)
      .mock(SearchService, {
        searchResults$,
        loading$,
        error$,
        updateQuery: jest.fn(),
        retry,
        exportResults,
      } as unknown as SearchService);
  });

  it('passes the term of the shown results to the search table', () => {
    const fixture = MockRender(SearchPageComponent);
    expect(ngMocks.find(SearchTableComponent).componentInstance.query).toBe('abc');

    searchResults$.next({ ...searchResults$.value, q: 'xyz' });
    fixture.detectChanges();
    expect(ngMocks.find(SearchTableComponent).componentInstance.query).toBe('xyz');
  });

  it('offers a retry instead of a hit count and a table after an error', () => {
    const fixture = MockRender(SearchPageComponent);
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.result-count')).not.toBeNull();
    expect(page.querySelector('[role="alert"]')).toBeNull();

    error$.next('Die Suche ist fehlgeschlagen.');
    fixture.detectChanges();

    const alert = page.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Die Suche ist fehlgeschlagen.');
    expect(page.querySelector('.result-count, app-search-table')).toBeNull();

    alert?.querySelector('button')?.click();
    expect(retry).toHaveBeenCalledTimes(1);

    error$.next(null);
    loading$.next(true);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"], .result-count')).toBeNull();
  });

  it('keeps the keyboard focus in the results area through a retry', () => {
    const fixture = MockRender(SearchPageComponent);
    const page = fixture.nativeElement as HTMLElement;
    const show = (error: string | null, loading: boolean) => {
      error$.next(error);
      loading$.next(loading);
      fixture.detectChanges();
    };
    const target = () => page.querySelector('[data-testid="retry-focus"]') as HTMLElement;
    const button = () => page.querySelector('[role="alert"] button') as HTMLButtonElement;

    show('Die Suche ist fehlgeschlagen.', false);
    button().focus();
    button().click();

    show(null, true);
    expect(document.activeElement).toBe(target());
    expect(target().textContent?.trim()).toBe('Suchergebnisse');
    show('Die Suche ist fehlgeschlagen.', false); // fails again
    expect(document.activeElement).toBe(target());

    button().click();
    show(null, true);
    show(null, false);
    expect(document.activeElement).toBe(target());
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('moves the focus also when the click looks like one of the mouse', () => {
    // Some screen readers click like a mouse, with `detail` 1.
    const fixture = MockRender(SearchPageComponent);
    error$.next('Die Suche ist fehlgeschlagen.');
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('[role="alert"] button') as HTMLElement;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

    expect(document.activeElement?.getAttribute('data-testid')).toBe('retry-focus');
  });

  // jsdom cannot scroll. A focusable element around the table would take the focus on a click in
  // it, and the arrow keys and Page Down would no longer reach a scroll container inside.
  it('lets screen readers find the retry label only while it has the focus', () => {
    const fixture = MockRender(SearchPageComponent);
    const target = fixture.nativeElement.querySelector('[data-testid="retry-focus"]');

    expect(target.getAttribute('aria-hidden')).toBe('true');
    target.focus();
    expect(target.hasAttribute('aria-hidden')).toBe(false);
    target.blur();
    expect(target.getAttribute('aria-hidden')).toBe('true');
  });

  it('has nothing focusable around the results table', () => {
    const fixture = MockRender(SearchPageComponent);
    const table = fixture.nativeElement.querySelector('app-search-table') as HTMLElement;

    expect(table.closest('[tabindex]')).toBeNull();
  });

  describe('export', () => {
    const found = { items: [], total: 30000, page: 1, pageSize: 25, q: 'abc' };
    let response$: Subject<SearchExport>;
    let click: jest.SpyInstance;

    beforeEach(() => {
      searchResults$.next(found);
      response$ = new Subject<SearchExport>();
      exportResults.mockReset().mockImplementation(() => response$);
      window.URL.createObjectURL = jest.fn(() => 'blob:export');
      window.URL.revokeObjectURL = jest.fn();
      click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    });

    afterEach(() => click.mockRestore());

    const setup = () => {
      const fixture = MockRender(SearchPageComponent);
      const page = fixture.nativeElement as HTMLElement;
      const button = () => page.querySelector('[data-testid="export-search"]') as HTMLButtonElement;
      const text = (role: string) =>
        page.querySelector(`[data-testid="export-${role}"]`)?.textContent?.trim();
      return { fixture, button, text };
    };
    const inactive = (button: HTMLElement) => button.getAttribute('aria-disabled') === 'true';

    it('downloads the file and says nothing when it holds all hits', () => {
      const { fixture, button, text } = setup();
      expect(button().textContent?.trim()).toBe('Treffer als XLSX exportieren');
      expect(inactive(button())).toBe(false);

      button().click();
      response$.next({ file: new Blob(), total: 12, exported: 12 });
      response$.complete();
      fixture.detectChanges();

      expect(click).toHaveBeenCalledTimes(1);
      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('AHB-Suche.xlsx');
      expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:export');
      expect(text('cut')).toBeFalsy();
      expect(text('error')).toBeUndefined();
      expect(inactive(button())).toBe(false);
    });

    it('says how many hits are in the file when it is cut', () => {
      const { fixture, button, text } = setup();

      button().click();
      response$.next({ file: new Blob(), total: 30000, exported: 20000 });
      fixture.detectChanges();

      expect(text('cut')).toBe(
        'Die Datei enthält nur die ersten 20000 von 30000 Treffern. ' +
          'Grenzen Sie die Suche ein, um alle zu exportieren.'
      );

      searchResults$.next({ ...found, q: 'xyz' });
      fixture.detectChanges();
      expect(text('cut')).toBeFalsy();
    });

    it('takes no second click while exporting and keeps the focus', () => {
      const { fixture, button } = setup();
      button().focus();

      button().click();
      fixture.detectChanges();
      button().click();

      expect(exportResults).toHaveBeenCalledTimes(1);
      expect(inactive(button())).toBe(true);
      expect(button().textContent?.trim()).toBe('Export läuft…');
      expect(document.activeElement).toBe(button());
    });

    it('reports a failed export and can try again', () => {
      const { fixture, button, text } = setup();

      button().click();
      response$.error(new Error('500'));
      fixture.detectChanges();

      expect(text('error')).toBe('Der Export ist fehlgeschlagen. Bitte versuchen Sie es erneut.');
      expect(click).not.toHaveBeenCalled();
      expect(inactive(button())).toBe(false);

      response$ = new Subject<SearchExport>();
      button().click();
      fixture.detectChanges();
      expect(text('error')).toBeUndefined();
    });

    it('says that the server is busy', () => {
      const { fixture, button, text } = setup();

      button().click();
      response$.error(new HttpErrorResponse({ status: 503 }));
      fixture.detectChanges();

      expect(text('error')).toBe(
        'Der Server erstellt gerade andere Exporte. Bitte versuchen Sie es in einigen Sekunden erneut.'
      );
      expect(inactive(button())).toBe(false);
    });

    it('works again at once when the export is cancelled, without a message', () => {
      const { fixture, button, text } = setup();

      button().click();
      response$.complete();
      fixture.detectChanges();

      expect(inactive(button())).toBe(false);
      expect(click).not.toHaveBeenCalled();
      expect(text('cut')).toBeFalsy();
      expect(text('error')).toBeUndefined();
    });

    it.each([
      ['there are no hits', () => searchResults$.next({ ...found, total: 0 })],
      ['a search is running', () => loading$.next(true)],
      ['the search failed', () => error$.next('Die Suche ist fehlgeschlagen.')],
    ])('is inactive while %s', (_, arrange) => {
      const { fixture, button } = setup();
      arrange();
      fixture.detectChanges();

      expect(inactive(button())).toBe(true);
      button().click();
      expect(exportResults).not.toHaveBeenCalled();
    });
  });
});
