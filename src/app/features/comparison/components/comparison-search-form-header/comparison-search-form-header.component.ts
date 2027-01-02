import {
  Component,
  DestroyRef,
  inject,
  input,
  output,
  effect,
  signal,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { PruefiInputComponent } from '../../../ahbs/components/pruefi-input/pruefi-input.component';
import { FormatVersionCacheService } from '../../../search/services/format-version-cache.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PrufidentifikatorenService } from '../../../../core/api';
import { Subscription, forkJoin, map } from 'rxjs';

let nextId = 0;

@Component({
  selector: 'app-comparison-search-form-header',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, PruefiInputComponent, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './comparison-search-form-header.component.html',
  // lets the fields give way when the header is tight (see header.component.html)
  host: { class: 'lg:min-w-0' },
})
export class ComparisonSearchFormHeaderComponent {
  /** Unique per instance: the header renders its form twice, desktop and mobile. */
  private readonly instance = nextId++;
  readonly formatVersionOldId = `header-format-version-old-${this.instance}`;
  readonly formatVersionNewId = `header-format-version-new-${this.instance}`;

  private readonly router = inject(Router);
  private readonly formatVersionCacheService = inject(FormatVersionCacheService);
  private readonly prufidentifikatorenService = inject(PrufidentifikatorenService);

  private readonly destroyRef = inject(DestroyRef);

  formatVersionOld = input<string>('');
  formatVersionNew = input<string>('');
  pruefi = input<string>('');
  navigateOnSubmit = input<boolean>(true);

  formatVersionOldChange = output<string>();
  formatVersionNewChange = output<string>();
  pruefiChange = output<string>();
  validationErrorChange = output<string | null>();

  formatVersions: string[] = [];
  validationError = signal<string | null>(null);
  isValidating = signal<boolean>(false);
  private validation?: Subscription;
  /** The Prüfi the user typed before both format versions were known (issue #1165). */
  private pruefiAwaitingVersions: string | null = null;

  headerSearchForm = new FormGroup({
    formatVersionOld: new FormControl('', Validators.required),
    formatVersionNew: new FormControl('', Validators.required),
    pruefi: new FormControl('', Validators.required),
  });

  /** Versions available for "old" selection (must be older than selected new version) */
  get availableOldVersions(): string[] {
    const newVersion = this.headerSearchForm.controls.formatVersionNew.value;
    if (!newVersion) return this.formatVersions;
    // Versions sorted asc (oldest first), so old versions are those less than new version
    return this.formatVersions.filter(v => v < newVersion);
  }

  /** Versions available for "new" selection (must be newer than selected old version) */
  get availableNewVersions(): string[] {
    const oldVersion = this.headerSearchForm.controls.formatVersionOld.value;
    if (!oldVersion) return this.formatVersions;
    // Versions sorted asc (oldest first), so new versions are those greater than old version
    return this.formatVersions.filter(v => v > oldVersion);
  }

  /** Format version to use for pruefi suggestions (use the new version from form) */
  get formatVersionForPruefi(): string | null {
    return this.headerSearchForm.controls.formatVersionNew.value;
  }

  constructor() {
    // Load format versions for dropdown options
    this.formatVersionCacheService
      .getFormatVersions()
      .pipe(takeUntilDestroyed())
      .subscribe(versions => {
        // Keep original order (oldest first, newest last)
        this.formatVersions = versions;
        // Note: Default values are set by the parent component to avoid race conditions
        // when multiple instances of this component exist (desktop + mobile)
      });

    effect(() => {
      const controls = this.headerSearchForm.controls;
      const formatVersionOld = this.formatVersionOld() || controls.formatVersionOld.value;
      const formatVersionNew = this.formatVersionNew() || controls.formatVersionNew.value;
      if (
        formatVersionOld !== controls.formatVersionOld.value ||
        formatVersionNew !== controls.formatVersionNew.value
      ) {
        this.headerSearchForm.patchValue(
          { formatVersionOld, formatVersionNew },
          { emitEvent: false }
        );
        untracked(() => this.onVersionsChanged());
      }
    });

    effect(() => {
      const newPruefi = this.pruefi();
      if (newPruefi && newPruefi !== this.headerSearchForm.get('pruefi')?.value) {
        this.headerSearchForm.patchValue({ pruefi: newPruefi }, { emitEvent: false });
        this.pruefiAwaitingVersions = null;
        this.cancelValidation();
      }
    });

    // Handle form control changes
    this.headerSearchForm.get('formatVersionOld')?.valueChanges.subscribe(value => {
      if (value) {
        this.formatVersionOldChange.emit(value);
      }
      this.onVersionsChanged();
    });

    this.headerSearchForm.get('formatVersionNew')?.valueChanges.subscribe(value => {
      if (value) {
        this.formatVersionNewChange.emit(value);
      }
      this.onVersionsChanged();
    });

    this.headerSearchForm.get('pruefi')?.valueChanges.subscribe(value => {
      this.cancelValidation();
      this.pruefiAwaitingVersions = null;
      if (value) {
        this.pruefiChange.emit(value);
        if (this.navigateOnSubmit()) {
          this.navigateToComparison(value);
        }
      }
    });
  }

  private navigateToComparison(pruefi: string) {
    const controls = this.headerSearchForm.controls;
    const fvOld = controls.formatVersionOld.value;
    const fvNew = controls.formatVersionNew.value;

    // Navigate if we have all required values (pruefi must be 5 digits)
    if (pruefi?.match(/^\d{5}$/)) {
      if (fvOld && fvNew) {
        this.validateAndNavigate(pruefi, fvOld, fvNew);
      } else {
        this.pruefiAwaitingVersions = pruefi;
      }
    }
  }

  private onVersionsChanged(): void {
    const pruefi = this.isValidating()
      ? this.headerSearchForm.controls.pruefi.value
      : this.pruefiAwaitingVersions;
    this.cancelValidation();
    this.pruefiAwaitingVersions = null;
    if (pruefi && this.navigateOnSubmit()) {
      this.navigateToComparison(pruefi);
    }
  }

  private validateAndNavigate(pruefi: string, fvOld: string, fvNew: string): void {
    this.setValidationError(null);
    this.isValidating.set(true);

    // Check if pruefi exists in both format versions.
    // Note: We fetch the full pruefi lists rather than using a dedicated existsPruefi() endpoint
    // because no such endpoint currently exists in the API. The pruefi lists are relatively small
    // (~200-300 entries per format version) and are likely already cached by the browser from
    // the pruefi-input autocomplete, so the performance impact is minimal.
    this.validation = forkJoin({
      oldVersionPruefis: this.prufidentifikatorenService
        .getPruefis({ 'format-version': fvOld })
        .pipe(map(pruefis => pruefis.map(p => p.pruefidentifikator))),
      newVersionPruefis: this.prufidentifikatorenService
        .getPruefis({ 'format-version': fvNew })
        .pipe(map(pruefis => pruefis.map(p => p.pruefidentifikator))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ oldVersionPruefis, newVersionPruefis }) => {
          this.isValidating.set(false);

          const existsInOld = oldVersionPruefis.includes(pruefi);
          const existsInNew = newVersionPruefis.includes(pruefi);

          if (!existsInOld && !existsInNew) {
            this.setValidationError(
              `Der Prüfidentifikator ${pruefi} ist weder in der Formatversion ${fvOld} noch in der ${fvNew} vorhanden.`
            );
            return;
          }

          if (!existsInOld) {
            this.setValidationError(
              `Der Prüfidentifikator ${pruefi} konnte nicht in der Formatversion ${fvOld} gefunden werden.`
            );
            return;
          }

          if (!existsInNew) {
            this.setValidationError(
              `Der Prüfidentifikator ${pruefi} konnte nicht in der Formatversion ${fvNew} gefunden werden.`
            );
            return;
          }

          // Both versions have the pruefi, navigate
          this.router.navigate(['/compare', pruefi], {
            queryParams: {
              'fv-old': fvOld,
              'fv-new': fvNew,
            },
          });
        },
        error: () => {
          this.isValidating.set(false);
          this.setValidationError('Ein Fehler ist bei der Validierung aufgetreten.');
        },
      });
  }

  /** Only the last input counts: a late response must not navigate to an earlier one (issue #1165). */
  private cancelValidation(): void {
    this.validation?.unsubscribe();
    this.isValidating.set(false);
  }

  private setValidationError(error: string | null): void {
    this.validationError.set(error);
    this.validationErrorChange.emit(error);
  }
}
