import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subject, finalize, takeUntil } from 'rxjs';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { SearchFilters, SortRule } from '../../../../core/api/models';
import { SearchResults, SearchService } from '../../services/search.service';
import { SearchTableComponent } from '../../components/search-table/search-table.component';
import { SearchFiltersComponent } from '../../components/search-filters/search-filters.component';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FooterComponent } from '../../../../shared/components/footer/footer.component';
import { SolutionsFooterComponent } from '../../../../shared/components/solutions-footer/solutions-footer.component';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

@Component({
  selector: 'app-search-page',
  templateUrl: './search-page.component.html',
  styleUrls: ['./search-page.component.scss'],
  imports: [
    RetryFocusTargetDirective,
    MatToolbarModule,
    MatIconModule,
    MatButtonModule,
    MatCardModule,
    MatProgressSpinnerModule,
    SearchTableComponent,
    SearchFiltersComponent,
    HeaderComponent,
    FooterComponent,
    SolutionsFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class SearchPageComponent implements OnInit, OnDestroy {
  private searchService = inject(SearchService);

  private destroy$ = new Subject<void>();

  searchResults: SearchResults | null = null;
  loading = false;
  error: string | null = null;
  exporting = false;
  exportError: string | null = null;
  /** Says that hits are missing in the last exported file. */
  exportCut: string | null = null;

  ngOnInit(): void {
    this.searchService.searchResults$.pipe(takeUntil(this.destroy$)).subscribe(results => {
      this.searchResults = results;
      // the messages were about the export of the search before
      this.exportError = null;
      this.exportCut = null;
    });

    this.searchService.loading$.pipe(takeUntil(this.destroy$)).subscribe(loading => {
      this.loading = loading;
    });

    this.searchService.error$.pipe(takeUntil(this.destroy$)).subscribe(error => {
      this.error = error;
    });

    // Trigger initial search
    this.searchService.updateQuery('');
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onPageChange(event: PageEvent): void {
    this.searchService.updatePage(event.pageIndex + 1);
  }

  onPageSizeChange(event: PageEvent): void {
    this.searchService.updatePageSize(event.pageSize);
  }

  onSortChange(event: Sort): void {
    const isSortableField = (value: string): value is SortRule['field'] => {
      const allowed: SortRule['field'][] = [
        'format_version',
        'format',
        'pruefidentifikator',
        'description',
        'segmentgroup_key',
        'segment_code',
        'data_element',
        'qualifier',
        'line_ahb_status',
        'line_name',
        'bedingung',
        'direction',
      ];
      return allowed.includes(value as SortRule['field']);
    };

    const sort: SortRule[] =
      event.direction && isSortableField(event.active)
        ? [{ field: event.active, direction: event.direction }]
        : [];
    this.searchService.updateSort(sort);
  }

  onQueryChange(query: string): void {
    this.searchService.updateQuery(query);
  }

  onFiltersChange(filters: SearchFilters): void {
    this.searchService.updateFilters(filters);
  }

  /** The button disappears: `focusTarget` stays and keeps the keyboard user's place. */
  onRetry(focusTarget: HTMLElement): void {
    focusTarget.focus({ preventScroll: true });
    this.searchService.retry();
  }

  get canExport(): boolean {
    return !this.loading && !this.error && !this.exporting && !!this.searchResults?.total;
  }

  onExport(): void {
    if (!this.canExport) return;
    this.exporting = true;
    this.exportError = null;
    this.exportCut = null;
    this.searchService
      .exportResults()
      .pipe(
        finalize(() => (this.exporting = false)),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: ({ file, total, exported }) => {
          const url = window.URL.createObjectURL(file);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'AHB-Suche.xlsx';
          link.click();
          window.URL.revokeObjectURL(url);
          if (exported < total) {
            this.exportCut =
              `Die Datei enthält nur die ersten ${exported} von ${total} Treffern. ` +
              'Grenzen Sie die Suche ein, um alle zu exportieren.';
          }
        },
        error: (error: unknown) => {
          this.exportError =
            error instanceof HttpErrorResponse && error.status === 503
              ? 'Der Server erstellt gerade andere Exporte. Bitte versuchen Sie es in einigen ' +
                'Sekunden erneut.'
              : 'Der Export ist fehlgeschlagen. Bitte versuchen Sie es erneut.';
        },
      });
  }

  onClearFilters(): void {
    this.searchService.clearFilters();
  }
}
