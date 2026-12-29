import { HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { SearchQueryRequest, SearchQueryResponse } from '../../../core/api/models';
import { SearchService as ApiSearchService } from '../../../core/api/services/search.service';
import { SearchExport, SearchResults, SearchService } from './search.service';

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
    expect(errors.at(-1)).toBe('Die Suche ist fehlgeschlagen. Bitte versuchen Sie es erneut.');

    service.updateQuery('z');
    jest.advanceTimersByTime(300);

    expect(responses.at(-1)).toEqual({ ...okResponse, q: 'z' });
    expect(errors.at(-1)).toBeNull();
    expect(responses[0]).toEqual({ ...emptyResponse, q: 'y' });
  });

  it('repeats the same search on retry', () => {
    const searchAhbLines = jest.fn<Observable<SearchQueryResponse>, [{ body: SearchQueryRequest }]>(
      () => of({ items: [], total: 0 })
    );
    TestBed.configureTestingModule({
      providers: [{ provide: ApiSearchService, useValue: { searchAhbLines } }],
    });
    const service = TestBed.inject(SearchService);
    service.searchResults$.subscribe();

    service.updateQuery('abc');
    service.updateSort([{ field: 'format', direction: 'desc' }]);
    service.updateFilters({ format: { in: ['UTILMD'] } });
    service.updatePage(3);
    jest.advanceTimersByTime(300);
    service.retry();
    jest.advanceTimersByTime(300);

    expect(searchAhbLines).toHaveBeenCalledTimes(2);
    const [[first], [second]] = searchAhbLines.mock.calls;
    expect(first.body).toMatchObject({ q: 'abc', page: 3 });
    expect(second).toEqual(first);
  });

  it('exports the current term, filters and sorting and reads both hit counts', () => {
    const file = new Blob(['xlsx']);
    const exportSearchAhbLines$Response = jest.fn(() =>
      of({
        body: file,
        headers: new HttpHeaders({ 'X-Total-Count': '30000', 'X-Exported-Count': '20000' }),
      })
    );
    TestBed.configureTestingModule({
      providers: [{ provide: ApiSearchService, useValue: { exportSearchAhbLines$Response } }],
    });
    const service = TestBed.inject(SearchService);
    service.updateQuery('abc');
    service.updateFilters({ format: { in: ['UTILMD'] } });
    service.updatePage(3);
    const received: SearchExport[] = [];

    service.exportResults().subscribe(result => received.push(result));

    expect(exportSearchAhbLines$Response).toHaveBeenCalledWith({
      body: {
        page: 3,
        pageSize: 25,
        sort: [{ field: 'format_version', direction: 'asc' }],
        q: 'abc',
        filters: { format: { in: ['UTILMD'] } },
      },
    });
    expect(received).toEqual([{ file, total: 30000, exported: 20000 }]);
  });

  it.each<[string, (service: SearchService) => void, boolean]>([
    ['the term', service => service.updateQuery('xyz'), true],
    ['a filter', service => service.updateFilters({ format: { in: ['UTILMD'] } }), true],
    ['the sorting', service => service.updateSort([]), true],
    ['only the page', service => service.updatePage(2), false],
    ['nothing', service => service.retry(), false],
  ])('cancels a running export when %s changes: %#', (_, change, cancelled) => {
    const response$ = new Subject<unknown>();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ApiSearchService,
          useValue: { exportSearchAhbLines$Response: () => response$ },
        },
      ],
    });
    const service = TestBed.inject(SearchService);
    let completed = false;
    service.exportResults().subscribe({ complete: () => (completed = true) });
    expect(response$.observed).toBe(true);

    change(service);

    expect(response$.observed).toBe(!cancelled);
    expect(completed).toBe(cancelled);
  });
});
