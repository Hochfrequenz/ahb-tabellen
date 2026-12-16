import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { throwError, of } from 'rxjs';
import { SearchService as ApiSearchService } from '../../../core/api/services/search.service';
import { SearchQueryResponse } from '../../../core/api/models';
import { SearchService } from './search.service';

describe('SearchService', () => {
  it('keeps searching after a failed request and clears the error on the next search', fakeAsync(() => {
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

    const responses: SearchQueryResponse[] = [];
    const errors: (string | null)[] = [];
    service.searchResults$.subscribe(r => responses.push(r));
    service.error$.subscribe(e => errors.push(e));

    service.updateQuery('y');
    tick(300);
    expect(errors.at(-1)).toBe('boom');

    service.updateQuery('z');
    tick(300);

    expect(responses.at(-1)).toEqual(okResponse);
    expect(errors.at(-1)).toBeNull();
  }));
});
