import { BehaviorSubject, of } from 'rxjs';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { SearchPageComponent } from './search-page.component';
import { SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';

describe('SearchPageComponent', () => {
  const state$ = new BehaviorSubject({ q: '' });

  beforeEach(async () => {
    await MockBuilder(SearchPageComponent).mock(SearchService, {
      state$,
      searchResults$: of({ items: [], total: 0, page: 1, pageSize: 25 }),
      loading$: of(false),
      error$: of(null),
      updateQuery: jest.fn(),
    } as unknown as SearchService);
  });

  it('passes the searched query to the search table', () => {
    state$.next({ q: 'abc' });
    const fixture = MockRender(SearchPageComponent);
    fixture.detectChanges();

    expect(ngMocks.find(SearchTableComponent).componentInstance.query).toBe('abc');
  });
});
