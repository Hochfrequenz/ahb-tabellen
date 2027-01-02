import { BehaviorSubject } from 'rxjs';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { SearchPageComponent } from './search-page.component';
import { SearchResults, SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

describe('SearchPageComponent', () => {
  let searchResults$: BehaviorSubject<SearchResults>;
  let loading$: BehaviorSubject<boolean>;
  let error$: BehaviorSubject<string | null>;
  const retry = jest.fn();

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
});
