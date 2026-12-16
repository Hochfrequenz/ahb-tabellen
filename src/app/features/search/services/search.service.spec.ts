import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { SearchQueryResponse } from '../../../core/api/models';
import { SearchService as ApiSearchService } from '../../../core/api/services/search.service';
import { SearchResults, SearchService } from './search.service';

describe('SearchService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('delivers each response with the term it was requested for', () => {
    const responses: Subject<SearchQueryResponse>[] = [];
    const searchAhbLines = jest.fn(() => {
      const response = new Subject<SearchQueryResponse>();
      responses.push(response);
      return response;
    });
    TestBed.configureTestingModule({
      providers: [{ provide: ApiSearchService, useValue: { searchAhbLines } }],
    });
    const service = TestBed.inject(SearchService);
    const received: SearchResults[] = [];
    service.searchResults$.subscribe(results => received.push(results));

    service.updateQuery('abc');
    jest.advanceTimersByTime(300);
    service.updateQuery('abcd'); // typed on while the first request is still running
    responses[0].next({ items: [], total: 1 });
    expect(received.map(results => results.q)).toEqual(['abc']);

    jest.advanceTimersByTime(300);
    responses[1].next({ items: [], total: 2 });
    expect(received.map(results => results.q)).toEqual(['abc', 'abcd']);
  });
});
