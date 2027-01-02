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
import { Title } from '@angular/platform-browser';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FooterComponent } from '../../../../shared/components/footer/footer.component';
import { SolutionsFooterComponent } from '../../../../shared/components/solutions-footer/solutions-footer.component';
import { ActivatedRoute, Router } from '@angular/router';
import { AhbTableComponent } from '../../components/ahb-table/ahb-table.component';
import { Ahb, AhbMigLinks, AhbService, MigService } from '../../../../core/api';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Observable, Subject, of } from 'rxjs';
import { map, catchError, takeUntil, distinctUntilChanged } from 'rxjs/operators';
import { AhbSearchFormHeaderComponent } from '../../components/ahb-search-form-header/ahb-search-form-header.component';
import { InputSearchEnhancedComponent } from '../../../../shared/components/input-search-enhanced/input-search-enhanced.component';
import { ExportButtonComponent } from '../../components/export-button/export-button.component';
import { IconCopyUrlComponent } from '../../../../shared/components/icon-copy-url/icon-copy-url.component';
import { FallbackPageComponent } from '../../../../shared/components/fallback-page/fallback-page.component';
import { DvgwFallbackPageComponent } from '../../../../shared/components/dvgw-fallback-page/dvgw-fallback-page.component';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { environment } from '../../../../environments/environment';
import { getFormatOfPruefidentifikator } from '@hochfrequenz/efoli';
import { hasEbdPruefiMapping } from '../../../../shared/utils/ebd-format-versions';
import { buildMakoProzesseUrl } from '../../../../shared/utils/mako-prozesse-url';
import { isDvgwPruefi } from '../../../../shared/utils/dvgw-pruefi.utils';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

type AhbLoadResult = { kind: 'loaded'; ahb: Ahb } | { kind: 'not-found' } | { kind: 'error' };

@Component({
  selector: 'app-ahb-page',
  standalone: true,
  imports: [
    RetryFocusTargetDirective,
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
  private readonly title = inject(Title);
  private readonly migService = inject(MigService);

  // State management
  formatVersion = signal<string>('');
  pruefi = signal<string>('');
  searchQuery = signal<string | undefined>('');
  /** `id_path` of the line this page was linked to (`?zeile=`). */
  linkedLine = signal<string | undefined>(undefined);
  edifactFormat = computed(() => this.getEdifactFormat(this.pruefi()));
  /** Link to the processes of this Prüfidentifikator. */
  makoProzesseUrl = computed(() => buildMakoProzesseUrl(this.pruefi()));
  /** Link to the EBDs mapped to this Prüfidentifikator (exact lookup in the EBD app). */
  ebdUrl = computed(
    () =>
      `${environment.ebdBaseUrl}/ebd/?formatversion=${encodeURIComponent(this.formatVersion())}&pruefi=${encodeURIComponent(this.pruefi())}`
  );
  /** The EBD app maps Prüfidentifikatoren to EBDs only from FV2510 on. */
  showEbdLink = computed(() => hasEbdPruefiMapping(this.formatVersion()));

  // Computed properties for fallback pages.
  // DVGW Prüfidentifikatoren (TSIMSG, SSQNOT) are only published as PDF by the DVGW and are
  // hidden from the regular table view (see dvgw-pruefi.utils / issue #814). The check is an
  // explicit allow-list because these Prüfis are not distinguishable via their EDIFACT format.
  isDvgwPruefi = computed(() => isDvgwPruefi(this.pruefi()));

  // View references
  table = viewChild(AhbTableComponent);
  scroll = viewChild<ElementRef>('scroll');

  // Data streams
  ahbResult$?: Observable<AhbLoadResult>;
  /** MIG element of each line (null while loading, with the MIG view off, or without MIG data). */
  migLinks = signal<AhbMigLinks | null>(null);

  private destroy$ = new Subject<void>();

  ngOnInit() {
    // Handle route parameters
    this.route.params.pipe(takeUntil(this.destroy$), distinctUntilChanged()).subscribe(params => {
      // resolveFormatVersionGuard has already replaced `current` and valid dates.
      const formatVersion = params['formatVersion'];
      const pruefi = params['pruefi'];

      if (formatVersion && pruefi) {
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
        const zeile = params['zeile'];
        this.linkedLine.set(typeof zeile === 'string' && zeile ? zeile : undefined);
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
    // Check if this is a DVGW Prüfidentifikator
    if (this.isDvgwPruefi()) {
      this.ahbResult$ = undefined;
      this.migLinks.set(null);
      return;
    }

    this.ahbResult$ = this.ahbService
      .getAhb$Json({
        'format-version': formatVersion,
        pruefi: pruefi,
      })
      .pipe(
        map((ahb): AhbLoadResult => {
          this.updateTitle({ pruefi, formatVersion, description: ahb.meta.description });
          return { kind: 'loaded', ahb };
        }),
        catchError(error =>
          of<AhbLoadResult>({ kind: error?.status === 404 ? 'not-found' : 'error' })
        )
      );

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
    this.navigateToAhb(newFormatVersion, this.pruefi());
  }

  onPruefiChange(newPruefi: string) {
    this.navigateToAhb(this.formatVersion(), newPruefi);
  }

  /** Keeps the search, drops the linked line: it belongs to the AHB left behind. */
  private navigateToAhb(formatVersion: string, pruefi: string): void {
    this.router.navigate(['/ahb', formatVersion, pruefi], {
      queryParams: { zeile: null },
      queryParamsHandling: 'merge',
    });
  }

  isLineMissing(lines: Ahb['lines']): boolean {
    const linked = this.linkedLine();
    return !!linked && !lines.some(line => line.id_path === linked);
  }

  /** The button disappears: `focusTarget` stays and keeps the keyboard user's place. */
  retryLoad(focusTarget: HTMLElement): void {
    focusTarget.focus({ preventScroll: true });
    this.loadAhbData(this.formatVersion(), this.pruefi());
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

  scrollToElement(
    element: HTMLElement,
    offsetY: number,
    behavior: ScrollBehavior = 'smooth'
  ): void {
    const scrollContainer = this.scroll();
    if (!scrollContainer?.nativeElement) return;

    // Get the scroll container
    const container = scrollContainer.nativeElement;

    // Calculate position accounting for header offset
    const elementRect = element.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const scrollTop = elementRect.top - containerRect.top + container.scrollTop - offsetY;

    container.scrollTo({ top: scrollTop, behavior });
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
}
