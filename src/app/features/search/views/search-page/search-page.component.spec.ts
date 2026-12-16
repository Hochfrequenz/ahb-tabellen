import { BehaviorSubject, of } from 'rxjs';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { SearchPageComponent } from './search-page.component';
import { SearchResults, SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';

describe('SearchPageComponent', () => {
  let searchResults$: BehaviorSubject<SearchResults>;

  beforeEach(async () => {
    searchResults$ = new BehaviorSubject<SearchResults>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 25,
      q: 'abc',
    });
    await MockBuilder(SearchPageComponent).mock(SearchService, {
      searchResults$,
      loading$: of(false),
      error$: of(null),
      updateQuery: jest.fn(),
    } as unknown as SearchService);
  });

  it('passes the term of the shown results to the search table', () => {
    const fixture = MockRender(SearchPageComponent);
    expect(ngMocks.find(SearchTableComponent).componentInstance.query).toBe('abc');

    searchResults$.next({ ...searchResults$.value, q: 'xyz' });
    fixture.detectChanges();
    expect(ngMocks.find(SearchTableComponent).componentInstance.query).toBe('xyz');
  });
});
