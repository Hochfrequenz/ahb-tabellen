import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatPaginator, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Subject, catchError, combineLatest, distinctUntilChanged, map, switchMap } from 'rxjs';

import {
  BedingungService,
  BedingungText,
  BedingungUsage,
  BedingungUsageLine,
} from '../../../../core/api';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import {
  ahbSearchQueryForKey,
  conditionKeyKind,
  splitConditionKeys,
} from '../../../../shared/utils/condition-keys';
import { RetryFocusTargetDirective } from '../../../../shared/directives/retry-focus-target.directive';

/** Prüfidentifikatoren per page; the API allows up to 100. */
export const PAGE_SIZE = 20;
/** Blocks start collapsed when a page holds more Prüfidentifikatoren than this. */
export const MAX_OPEN_BLOCKS = 3;
/** Prüfidentifikatoren named after "gilt für" before "und n weitere". */
const SHOWN_PRUEFIS = 5;

interface Request {
  formatVersion: string;
  format: string;
  key: string;
  pruefi: string;
  page: number;
  /** A page change of the result shown: that stays in place while the next page loads. */
  paging: boolean;
  /** Where the focus waits for the answer, if "Erneut versuchen" asked. */
  retryTarget?: HTMLElement;
}

type State =
  | { kind: 'loading' }
  | { kind: 'loaded'; usage: BedingungUsage }
  | { kind: 'error'; message: string; retryable: boolean; filter: boolean };

@Component({
  selector: 'app-bedingung-page',
  standalone: true,
  imports: [
    RetryFocusTargetDirective,
    FormsModule,
    NgTemplateOutlet,
    MatPaginatorModule,
    RouterLink,
    HeaderComponent,
  ],
  templateUrl: './bedingung-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BedingungPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(BedingungService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = PAGE_SIZE;
  readonly splitKeys = splitConditionKeys;

  /** The route's values as typed in the URL (the guard has resolved `current` and dates). */
  readonly formatVersionParam = signal('');
  readonly formatParam = signal('');
  readonly keyParam = signal('');
  /** The filter, from the page URL. */
  readonly pruefiFilter = signal('');
  /** Component state, not part of the URL. */
  readonly page = signal(1);
  /** What the filter input holds; applied on submit. */
  filterInput = '';

  readonly state = signal<State>({ kind: 'loading' });
  /** The next page is on its way; the page shown stays and is marked busy. */
  readonly pageLoading = signal(false);
  /** The API refused the `pruefi` filter: the message goes to the filter, the rest stays. */
  readonly filterError = signal<string | null>(null);
  /** The filter the shown result was asked with (the URL may already hold a refused one). */
  readonly shownFilter = signal('');
  /** A failed page request: the page shown stays, the message goes above the list. */
  readonly pageError = signal<{ message: string; retryable: boolean; page: number } | null>(null);
  readonly usage = computed(() => {
    const s = this.state();
    return s.kind === 'loaded' ? s.usage : null;
  });
  /** Blocks the reader has toggled; see {@link isOpen}. */
  private readonly toggled = signal<ReadonlySet<string>>(new Set());

  private readonly paginator = viewChild(MatPaginator);
  private readonly requests = new Subject<Request>();
  /** Whether the request whose answer is handled now was a page change. */
  private requestWasPaging = false;
  private retryTarget?: HTMLElement;
  private scope = '';

  constructor() {
    this.requests
      .pipe(
        switchMap(req => {
          this.pageError.set(null);
          this.filterError.set(null);
          this.requestWasPaging = req.paging;
          this.retryTarget = req.retryTarget;
          if (req.paging) this.pageLoading.set(true);
          else this.state.set({ kind: 'loading' });
          return this.service
            .getBedingungUsage({
              'format-version': req.formatVersion,
              format: req.format,
              key: req.key,
              page: req.page,
              pageSize: PAGE_SIZE,
              ...(req.pruefi ? { pruefi: req.pruefi } : {}),
            })
            .pipe(
              map((usage): State => ({ kind: 'loaded', usage })),
              catchError((err): [State] => {
                const { message, value } = this.errorMessage(err, req);
                const invalid = (err as { status?: number })?.status === 400;
                return [
                  {
                    kind: 'error',
                    message,
                    retryable: !invalid,
                    filter: invalid && req.pruefi !== '' && value === req.pruefi,
                  },
                ];
              })
            );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(state => {
        this.pageLoading.set(false);
        const shown = this.usage();
        if (state.kind === 'error' && state.filter) {
          // A refused filter: the controls stay to correct or clear it, the loaded page stays too.
          this.filterError.set(state.message);
          if (shown) {
            this.page.set(shown.page);
            const paginator = this.paginator();
            if (paginator) paginator.pageIndex = shown.page - 1;
          } else {
            this.state.set(state);
          }
          setTimeout(() =>
            (document.querySelector('input[name=pruefi]') as HTMLInputElement | null)?.focus()
          );
          return;
        }
        if (state.kind === 'error' && this.requestWasPaging && shown) {
          // Only the first load shows the full error state: a failing page change keeps the page
          // readable, goes back to the page number still shown and moves focus to "Erneut versuchen".
          this.pageError.set({
            message: state.message,
            retryable: state.retryable,
            page: this.page(),
          });
          this.page.set(shown.page);
          // The paginator moved itself on the click; the binding alone sees no change.
          const paginator = this.paginator();
          if (paginator) paginator.pageIndex = shown.page - 1;
          const retryTarget = this.retryTarget;
          setTimeout(() => {
            // After a retry the focus waits on its target; anywhere else, the reader has moved on.
            if (retryTarget && document.activeElement !== retryTarget) return;
            (
              document.querySelector('[data-testid=page-error] button') as HTMLElement | null
            )?.focus();
          });
          return;
        }
        this.toggled.set(new Set());
        this.state.set(state);
        if (state.kind === 'loaded') {
          const u = state.usage;
          this.shownFilter.set(this.pruefiFilter());
          this.title.setTitle(
            `Bedingung [${u.bedingung}] | ${u.formatVersion} ${this.formatParam().toUpperCase()}`
          );
        }
      });

    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(
        map(([params, query]) => ({
          formatVersion: params.get('formatVersion') ?? '',
          format: params.get('format') ?? '',
          key: params.get('key') ?? '',
          pruefi: query.get('pruefi') ?? '',
        })),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(p => {
        this.formatVersionParam.set(p.formatVersion);
        this.formatParam.set(p.format);
        this.keyParam.set(p.key);
        // Only the filter changed: the shown page stays until the answer is there.
        const scope = `${p.formatVersion}|${p.format}|${p.key}`;
        const sameScope = scope === this.scope && this.usage() !== null;
        this.scope = scope;
        this.pruefiFilter.set(p.pruefi);
        this.filterInput = p.pruefi;
        this.page.set(1);
        this.load(sameScope);
      });
  }

  private load(paging = false, retryTarget?: HTMLElement): void {
    this.requests.next({
      formatVersion: this.formatVersionParam(),
      format: this.formatParam(),
      key: this.keyParam(),
      pruefi: this.pruefiFilter(),
      page: this.page(),
      paging,
      retryTarget,
    });
  }

  /**
   * "Die Angabe „{value}“ ist ungültig." plus the API's reason. The value is the one of the
   * route (or the filter) that the API's message names, else the key.
   */
  private errorMessage(err: unknown, req: Request): { message: string; value: string } {
    const e = err as { status?: number; error?: { message?: string } };
    const reason = e?.error?.message;
    if (e?.status === 400 && reason) {
      const value =
        [req.formatVersion, req.format, req.key, req.pruefi].find(
          v => v !== '' && (reason.includes(`: ${v}.`) || reason.includes(`: ${v} `))
        ) ?? req.key;
      return { message: `Die Angabe „${value}“ ist ungültig. ${reason}`, value };
    }
    return { message: 'Die Verwendung der Bedingung konnte nicht geladen werden.', value: '' };
  }

  /** The button disappears: `focusTarget` stays and keeps the keyboard user's place. */
  retry(focusTarget: HTMLElement): void {
    focusTarget.focus({ preventScroll: true });
    const failed = this.pageError();
    if (failed) {
      this.page.set(failed.page);
      this.load(true, focusTarget);
      return;
    }
    this.load(false, focusTarget);
  }

  applyFilter(): void {
    const pruefi = this.filterInput.trim();
    this.navigateWithFilter(pruefi || null);
  }

  clearFilter(): void {
    this.filterInput = '';
    this.navigateWithFilter(null);
  }

  private navigateWithFilter(pruefi: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { pruefi },
      queryParamsHandling: 'merge',
    });
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.load(true);
    document.getElementById('bedingung-pruefis')?.scrollIntoView?.({ block: 'start' });
  }

  /** The key of the page, as the API normalised it once loaded. */
  readonly key = computed(() => this.usage()?.bedingung ?? this.keyParam());
  readonly formatVersion = computed(() => this.usage()?.formatVersion ?? this.formatVersionParam());
  readonly format = computed(() => this.formatParam().toUpperCase());
  readonly kind = computed(() => conditionKeyKind(this.key()));
  /** "Paket" or "UB-Bedingung" for a key that is one; its text is then its "Auflösung". */
  readonly kindLabel = computed(() => {
    switch (this.kind()) {
      case 'package':
        return 'Paket';
      case 'ub':
        return 'UB-Bedingung';
      default:
        return null;
    }
  });
  readonly textLabel = computed(() => (this.kindLabel() ? 'Auflösung' : 'Text'));

  /** Several texts: for the whole result, "gilt für" tells which applies where; with a filter they are all of one Prüfidentifikator. */
  readonly severalTexts = computed(() => (this.usage()?.texts.length ?? 0) > 1);

  /** Announced to screen readers after a page change. */
  readonly pageStatus = computed(() => {
    const u = this.usage();
    return u ? `Seite ${u.page} von ${Math.max(1, Math.ceil(u.totalPruefis / PAGE_SIZE))}` : '';
  });

  hitLabel(pruefi: string, line: BedingungUsageLine): string {
    const where = [line.segmentgroupKey, line.segmentCode, line.dataElement]
      .filter(Boolean)
      .join(' ');
    return `AHB ${pruefi} öffnen, Zeile ${where}`.trim();
  }

  isOpen(pruefi: string): boolean {
    const collapsedByDefault = (this.usage()?.pruefis.length ?? 0) > MAX_OPEN_BLOCKS;
    // Toggling flips the default: a collapsed page opens blocks, an open one closes them.
    return this.toggled().has(pruefi) === collapsedByDefault;
  }

  toggle(pruefi: string): void {
    const next = new Set(this.toggled());
    if (!next.delete(pruefi)) next.add(pruefi);
    this.toggled.set(next);
  }

  /** "gilt für: 55001, … und n weitere" */
  appliesTo(text: BedingungText): string {
    const ids = text.pruefidentifikatoren;
    const shown = ids.slice(0, SHOWN_PRUEFIS).join(', ');
    const rest = ids.length - SHOWN_PRUEFIS;
    return rest > 0 ? `${shown} und ${rest} weitere` : shown;
  }

  qualifier(line: BedingungUsageLine): string {
    return line.qualifier ?? '-';
  }

  viaLabel(line: BedingungUsageLine): string {
    return line.via.map(v => (v === null ? 'direkt' : `[${v}]`)).join(', ');
  }

  /** `?query=` of the hit link: the key for direct use, else the first `via`. */
  hitQuery(line: BedingungUsageLine): string {
    const first = line.via.find((v): v is string => v !== null);
    return ahbSearchQueryForKey(line.via.includes(null) ? this.key() : (first ?? this.key()));
  }

  /** The Prüfidentifikator range shown in the counter, e.g. "12 Prüfidentifikatoren · 87 Zeilen". */
  countLabel(u: BedingungUsage): string {
    const pruefis = `${u.totalPruefis} ${u.totalPruefis === 1 ? 'Prüfidentifikator' : 'Prüfidentifikatoren'}`;
    return `${pruefis} · ${u.totalLines} ${u.totalLines === 1 ? 'Zeile' : 'Zeilen'}`;
  }
}
