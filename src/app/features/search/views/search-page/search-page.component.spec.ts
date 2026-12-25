import { BehaviorSubject } from 'rxjs';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { SearchPageComponent } from './search-page.component';
import { SearchResults, SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';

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
    await MockBuilder(SearchPageComponent).mock(SearchService, {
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
    const region = () => page.querySelector('[aria-label="Suchergebnisse"]') as HTMLElement;

    show('Die Suche ist fehlgeschlagen.', false);
    const button = region()?.querySelector('button') as HTMLButtonElement;
    button.focus();
    button.click(); // Enter or Space on a button: a click with `detail` 0

    show(null, true);
    expect(document.activeElement).toBe(region());
    show('Die Suche ist fehlgeschlagen.', false); // fails again
    expect(document.activeElement).toBe(region());
    expect(region().querySelector('button')).not.toBeNull();

    (region().querySelector('button') as HTMLButtonElement).click();
    show(null, true);
    show(null, false);
    expect(document.activeElement).toBe(region());
    expect(region().querySelector('app-search-table')).not.toBeNull();
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('does not move the focus on a retry with the mouse', () => {
    const fixture = MockRender(SearchPageComponent);
    error$.next('Die Suche ist fehlgeschlagen.');
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('[role="alert"] button') as HTMLElement;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

    expect(retry).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(document.body);
  });
});
