import { Component, OnInit, forwardRef, ChangeDetectionStrategy, inject } from '@angular/core';
import {
  ControlValueAccessor,
  FormControl,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { FormatVersionsService } from '../../../../core/api';
import { Observable, map, tap } from 'rxjs';
import { CommonModule } from '@angular/common';
import {
  getCurrentEdifactFormatVersion,
  getEdifactFormatVersionLabel,
  EdifactFormatVersion,
} from '@hochfrequenz/efoli';

let nextId = 0;

@Component({
  selector: 'app-format-version-select',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './format-version-select.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => FormatVersionSelectComponent),
      multi: true,
    },
  ],
})
export class FormatVersionSelectComponent implements ControlValueAccessor, OnInit {
  private readonly formatVersionsService = inject(FormatVersionsService);

  control = new FormControl<string>('');
  /** Unique per instance: the header renders its form twice, desktop and mobile. */
  readonly selectId = `format-version-select-${nextId++}`;

  formatVersions$!: Observable<{ value: string; label: string }[]>;

  public onChange?: (formatVersion: string | null) => void;

  ngOnInit(): void {
    this.control.disable({ emitEvent: false });
    this.formatVersions$ = this.formatVersionsService.getFormatVersions().pipe(
      map(versions =>
        versions.map(v => ({
          value: v,
          label: this.getFormatVersionLabel(v),
        }))
      ),
      tap(() => {
        if (!this.control.value) {
          this.control.setValue(getCurrentEdifactFormatVersion());
        }
        this.control.enable({ emitEvent: false });
      })
    );

    // Subscribe to value changes
    this.control.valueChanges.subscribe(value => {
      if (this.onChange) {
        this.onChange(value);
      }
    });
  }

  writeValue(formatVersion: string): void {
    this.control.setValue(formatVersion, { emitEvent: false });
  }

  registerOnChange(fn: (formatVersion: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(): void {
    // do nothing
  }

  setDisabledState?(isDisabled: boolean): void {
    if (isDisabled) {
      this.control.disable({ emitEvent: false });
    } else {
      this.control.enable({ emitEvent: false });
    }
  }

  private getFormatVersionLabel(formatVersion: string): string {
    const knownVersions = Object.values(EdifactFormatVersion) as string[];
    if (knownVersions.includes(formatVersion)) {
      return getEdifactFormatVersionLabel(formatVersion as EdifactFormatVersion);
    }
    return formatVersion;
  }
}
