import { Injectable, inject } from '@angular/core';
import {
  BehaviorSubject,
  Observable,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  map,
  switchMap,
  tap,
  catchError,
  of,
  takeUntil,
} from 'rxjs';
import { SearchService as ApiSearchService } from '../../../core/api/services/search.service';
import {
  SearchQueryRequest,
  SearchQueryResponse,
  SortRule,
  SearchFilters,
} from '../../../core/api/models';

export interface SearchState {
  page: number;
  pageSize: number;
  sort: SortRule[];
  q: string;
  filters: SearchFilters;
}

/** A response together with the term it was requested for. */
export type SearchResults = SearchQueryResponse & { q: string };

/** The XLSX of a search; `exported` is smaller than `total` when hits are missing in it. */
export interface SearchExport {
  file: Blob;
  total: number;
  exported: number;
}

@Injectable({
  providedIn: 'root',
})
export class SearchService {
  private apiSearchService = inject(ApiSearchService);

  private readonly initialState: SearchState = {
    page: 1,
    pageSize: 25,
    sort: [{ field: 'format_version', direction: 'asc' }],
    q: '',
    filters: {},
  };

  private readonly stateSubject = new BehaviorSubject<SearchState>(this.initialState);
  private readonly loadingSubject = new BehaviorSubject<boolean>(false);
  private readonly errorSubject = new BehaviorSubject<string | null>(null);

  public readonly state$ = this.stateSubject.asObservable();
  public readonly loading$ = this.loadingSubject.asObservable();
  public readonly error$ = this.errorSubject.asObservable();

  public readonly searchResults$: Observable<SearchResults> = combineLatest([
    this.state$.pipe(debounceTime(300), distinctUntilChanged()),
  ]).pipe(
    tap(() => {
      this.loadingSubject.next(true);
      this.errorSubject.next(null); // Clear any previous errors
    }),
    switchMap(([state]) =>
      this.performSearch(state).pipe(
        tap(() => this.loadingSubject.next(false)),
        catchError(() => {
          this.loadingSubject.next(false);
          this.errorSubject.next('Die Suche ist fehlgeschlagen. Bitte versuchen Sie es erneut.');
          // Return a fallback response for this request only; the outer stream stays alive
          return of({
            items: [],
            total: 0,
            page: 1,
            pageSize: 25,
          } as SearchQueryResponse);
        }),
        map(response => ({ ...response, q: state.q }))
      )
    )
  );

  updatePage(page: number): void {
    this.updateState({ page });
  }

  updatePageSize(pageSize: number): void {
    this.updateState({ pageSize, page: 1 });
  }

  updateSort(sort: SortRule[]): void {
    this.updateState({ sort, page: 1 });
  }

  updateQuery(q: string): void {
    this.updateState({ q, page: 1 });
  }

  updateFilters(filters: SearchFilters): void {
    this.updateState({ filters, page: 1 });
  }

  clearFilters(): void {
    this.updateState({ filters: {}, page: 1 });
  }

  /** Repeats the current search, with the same term, filters, sorting and page. */
  retry(): void {
    this.updateState({});
  }

  /**
   * All hits of the current search, not only the shown page. A change of the term, the filters or
   * the sorting cancels the request, and the result completes without a value.
   */
  exportResults(): Observable<SearchExport> {
    const body = this.toRequest(this.stateSubject.value);
    const hits = ({ q, filters, sort }: SearchState) => JSON.stringify([q, filters, sort]);
    const exported = hits(this.stateSubject.value);
    return this.apiSearchService.exportSearchAhbLines$Response({ body }).pipe(
      takeUntil(this.state$.pipe(filter(state => hits(state) !== exported))),
      map(response => ({
        file: response.body,
        total: Number(response.headers.get('X-Total-Count')),
        exported: Number(response.headers.get('X-Exported-Count')),
      }))
    );
  }

  clearError(): void {
    this.errorSubject.next(null);
  }

  private updateState(updates: Partial<SearchState>): void {
    const currentState = this.stateSubject.value;
    const newState = { ...currentState, ...updates };
    this.stateSubject.next(newState);
  }

  private performSearch(state: SearchState): Observable<SearchQueryResponse> {
    return this.apiSearchService.searchAhbLines({ body: this.toRequest(state) });
  }

  private toRequest(state: SearchState): SearchQueryRequest {
    return {
      page: state.page,
      pageSize: state.pageSize,
      sort: state.sort,
      q: state.q,
      filters: state.filters,
    };
  }
}
