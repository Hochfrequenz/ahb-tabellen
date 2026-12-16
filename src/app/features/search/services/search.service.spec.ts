import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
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

  it('keeps searching after a failed request and clears the error on the next search', () => {
    const okResponse = {
      items: [{ id: 'z' }],
      total: 1,
      page: 1,
      pageSize: 25,
    } as unknown as SearchQueryResponse;
    const emptyResponse = {
      items: [],
      total: 0,
      page: 1,
      pageSize: 25,
    } as unknown as SearchQueryResponse;
    const apiMock = {
      searchAhbLines: jest.fn(({ body }: { body: { q: string } }) => {
        if (body.q === 'y') {
          return throwError(() => new Error('boom'));
        }
        return of(body.q === 'z' ? okResponse : emptyResponse);
      }),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiSearchService, useValue: apiMock }],
    });
    const service = TestBed.inject(SearchService);

    const responses: SearchResults[] = [];
    const errors: (string | null)[] = [];
    service.searchResults$.subscribe(r => responses.push(r));
    service.error$.subscribe(e => errors.push(e));

    service.updateQuery('y');
    jest.advanceTimersByTime(300);
    expect(errors.at(-1)).toBe('boom');

    service.updateQuery('z');
    jest.advanceTimersByTime(300);

    expect(responses.at(-1)).toEqual({ ...okResponse, q: 'z' });
    expect(errors.at(-1)).toBeNull();
    expect(responses[0]).toEqual({ ...emptyResponse, q: 'y' });
  });
});
