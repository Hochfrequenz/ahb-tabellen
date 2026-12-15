import {
  Component,
  ElementRef,
  viewChild,
  OnInit,
  OnDestroy,
  signal,
  computed,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Title } from '@angular/platform-browser';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FooterComponent } from '../../../../shared/components/footer/footer.component';
import {
  isMakoProzesseLive,
  SolutionsFooterComponent,
} from '../../../../shared/components/solutions-footer/solutions-footer.component';
import { ActivatedRoute, Router } from '@angular/router';
import { AhbTableComponent } from '../../components/ahb-table/ahb-table.component';
import { Ahb, AhbMigLinks, AhbService, MigService } from '../../../../core/api';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Observable, Subject, of } from 'rxjs';
import { map, shareReplay, catchError, takeUntil, distinctUntilChanged, tap } from 'rxjs/operators';
import { AhbSearchFormHeaderComponent } from '../../components/ahb-search-form-header/ahb-search-form-header.component';
import { InputSearchEnhancedComponent } from '../../../../shared/components/input-search-enhanced/input-search-enhanced.component';
import { ExportButtonComponent } from '../../components/export-button/export-button.component';
import { IconCopyUrlComponent } from '../../../../shared/components/icon-copy-url/icon-copy-url.component';
import { FallbackPageComponent } from '../../../../shared/components/fallback-page/fallback-page.component';
import { DvgwFallbackPageComponent } from '../../../../shared/components/dvgw-fallback-page/dvgw-fallback-page.component';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { environment } from '../../../../environments/environment';
import { getFormatOfPruefidentifikator, getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';
import { isDvgwPruefi } from '../../../../shared/utils/dvgw-pruefi.utils';

@Component({
  selector: 'app-ahb-page',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    HeaderComponent,
    FooterComponent,
    SolutionsFooterComponent,
    AhbTableComponent,
    CommonModule,
    AhbSearchFormHeaderComponent,
    InputSearchEnhancedComponent,
    ExportButtonComponent,
    IconCopyUrlComponent,
    FallbackPageComponent,
    DvgwFallbackPageComponent,
    MatProgressSpinnerModule,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './ahb-page.component.html',
})
export class AhbPageComponent implements OnInit, OnDestroy {
  private readonly ahbService = inject(AhbService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly title = inject(Title);
  private readonly migService = inject(MigService);

  // State management
  formatVersion = signal<string>('');
  pruefi = signal<string>('');
  searchQuery = signal<string | undefined>('');
  edifactFormat = computed(() => this.getEdifactFormat(this.pruefi()));
  /** Link to the processes of this Prüfidentifikator; hidden until MaKo-Prozesse is live. */
  showMakoProzesse = isMakoProzesseLive(new Date());
  makoProzesseUrl = computed(
    () => `${environment.makoProzesseBaseUrl}/prozesse?q=${encodeURIComponent(this.pruefi())}`
  );

  // Computed properties for fallback pages.
  // DVGW Prüfidentifikatoren (TSIMSG, SSQNOT) are only published as PDF by the DVGW and are
  // hidden from the regular table view (see dvgw-pruefi.utils / issue #814). The check is an
  // explicit allow-list because these Prüfis are not distinguishable via their EDIFACT format.
  isDvgwPruefi = computed(() => isDvgwPruefi(this.pruefi()));

  // View references
  table = viewChild(AhbTableComponent);
  scroll = viewChild<ElementRef>('scroll');

  // Data streams
  ahb$?: Observable<Ahb>;
  lines$?: Observable<Ahb['lines']>;
  errorOccurred = false;
  /** MIG element of each line (null while loading, with the MIG view off, or without MIG data). */
  migLinks = signal<AhbMigLinks | null>(null);

  private destroy$ = new Subject<void>();

  ngOnInit() {
    this.triggerWarmupIfNeeded();
    // Handle route parameters
    this.route.params.pipe(takeUntil(this.destroy$), distinctUntilChanged()).subscribe(params => {
      const formatVersion = params['formatVersion'];
      const pruefi = params['pruefi'];

      if (formatVersion && pruefi) {
        if (formatVersion.toLowerCase() === 'current') {
          const resolvedVersion = getCurrentEdifactFormatVersion();
          this.formatVersion.set(resolvedVersion);
          this.pruefi.set(pruefi);
          this.router.navigate(['/ahb', resolvedVersion, pruefi], {
            replaceUrl: true,
          });
          return;
        }
        this.formatVersion.set(formatVersion);
        this.pruefi.set(pruefi);
        this.loadAhbData(formatVersion, pruefi);
        this.updateTitle({ pruefi, formatVersion });
      }
    });

    // Handle search query params
    this.route.queryParams
      .pipe(takeUntil(this.destroy$), distinctUntilChanged())
      .subscribe(params => {
        const query = params['query'];
        if (query) {
          this.searchQuery.set(query);
          this.triggerSearch(query);
        }
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadAhbData(formatVersion: string, pruefi: string) {
    this.errorOccurred = false;

    // Check if this is a DVGW Prüfidentifikator
    if (this.isDvgwPruefi()) {
      this.errorOccurred = true;
      this.ahb$ = of({} as Ahb);
      this.lines$ = of([]);
      return;
    }

    this.ahb$ = this.ahbService
      .getAhb$Json({
        'format-version': formatVersion,
        pruefi: pruefi,
      })
      .pipe(
        tap(ahb => {
          if (ahb && (ahb as Ahb).meta) {
            this.updateTitle({
              pruefi,
              formatVersion,
              description: (ahb as Ahb).meta.description,
            });
          }
        }),
        shareReplay(1),
        catchError(error => {
          if (error.status === 404) {
            this.errorOccurred = true;
          }
          return of({} as Ahb);
        })
      );

    this.lines$ = this.ahb$.pipe(map(ahb => ahb.lines));
    this.loadMigLinks(formatVersion, pruefi);
  }

  /** Optional extra: without MIG data the table simply has no MIG column. */
  private loadMigLinks(formatVersion: string, pruefi: string): void {
    this.migLinks.set(null);
    if (!environment.enableMigView) return;
    this.migService
      .getAhbMigLinks({ 'format-version': formatVersion, pruefi })
      .pipe(
        catchError(() => of(null)),
        takeUntil(this.destroy$)
      )
      .subscribe(links => {
        // Ignore a late answer for a Prüfi the user has already left.
        if (this.pruefi() === pruefi && this.formatVersion() === formatVersion) {
          this.migLinks.set(links);
        }
      });
  }

  onFormatVersionChange(newFormatVersion: string) {
    this.router.navigate(['/ahb', newFormatVersion, this.pruefi()]);
  }

  onPruefiChange(newPruefi: string) {
    this.router.navigate(['/ahb', this.formatVersion(), newPruefi]);
  }

  triggerSearch(query: string | undefined) {
    if (!query) return;
  }

  private updateTitle(params: {
    pruefi: string;
    formatVersion: string;
    description?: string;
  }): void {
    const { pruefi, formatVersion, description } = params;
    const appName = 'AHB Tabellen';
    const base = description ? `${pruefi} – ${description}` : `${pruefi}`;
    const suffix = formatVersion;
    const full = [base, suffix, appName].filter(Boolean).join(' | ');
    this.title.setTitle(full);
  }

  scrollToElement(element: HTMLElement, offsetY: number): void {
    const scrollContainer = this.scroll();
    if (!scrollContainer?.nativeElement) return;

    // Get the scroll container
    const container = scrollContainer.nativeElement;

    // Calculate position accounting for header offset
    const elementRect = element.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const scrollTop = elementRect.top - containerRect.top + container.scrollTop - offsetY;

    // Scroll smoothly to the element
    container.scrollTo({
      top: scrollTop,
      behavior: 'smooth',
    });
  }

  onSearchQueryChange(query: string | undefined) {
    this.searchQuery.set(query);
  }

  onNextClick() {
    const tableComponent = this.table();
    if (tableComponent) {
      tableComponent.nextResult();
    }
  }

  onPreviousClick() {
    const tableComponent = this.table();
    if (tableComponent) {
      tableComponent.previousResult();
    }
  }

  private getEdifactFormat(pruefi: string): string {
    try {
      const format = getFormatOfPruefidentifikator(pruefi);
      if (format === 'UTILMDG') return 'UTILMD Gas';
      if (format === 'UTILMDS') return 'UTILMD Strom';
      return format;
    } catch {
      return '';
    }
  }

  private triggerWarmupIfNeeded(): void {
    try {
      const storageKey = 'ahbicht-functions-warmup-triggered';
      if (sessionStorage.getItem(storageKey)) {
        return;
      }
      const warmupUrl = environment.warmupUrl;
      if (!warmupUrl) {
        return;
      }
      // Fire-and-forget; ignore result and errors
      this.http
        .get(warmupUrl, { responseType: 'text' })
        .pipe(catchError(() => of(null)))
        .subscribe(() => sessionStorage.setItem(storageKey, 'true'));
    } catch {
      // Access to sessionStorage can fail in some browsers modes; ignore
    }
  }
}
