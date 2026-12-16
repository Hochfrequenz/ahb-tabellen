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
});
