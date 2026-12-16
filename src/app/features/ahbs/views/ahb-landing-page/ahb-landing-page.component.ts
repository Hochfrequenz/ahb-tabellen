import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FooterComponent } from '../../../../shared/components/footer/footer.component';
import { SolutionsFooterComponent } from '../../../../shared/components/solutions-footer/solutions-footer.component';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { AhbSearchFormHeaderComponent } from '../../components/ahb-search-form-header/ahb-search-form-header.component';
import { InputSearchEnhancedComponent } from '../../../../shared/components/input-search-enhanced/input-search-enhanced.component';

@Component({
  selector: 'app-ahb-landing-page',
  standalone: true,
  imports: [
    HeaderComponent,
    FooterComponent,
    FormsModule,
    ReactiveFormsModule,
    AhbSearchFormHeaderComponent,
    InputSearchEnhancedComponent,
    SolutionsFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './ahb-landing-page.component.html',
})
export class AhbLandingPageComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  form = new FormGroup({
    formatVersion: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    pruefi: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
  });

  /** A complete Prüfi was typed before the format version was known (issue #1165). */
  navigateOnceVersionIsKnown = false;

  constructor() {
    // Subscribe to pruefi value changes
    this.form.controls.pruefi.valueChanges.subscribe(value => {
      // If we have a 5-digit number and a format version, navigate immediately
      if (value?.match(/^\d{5}$/) && this.form.controls.formatVersion.value) {
        this.onClickSubmit();
      }
    });
  }

  ngOnInit(): void {
    this.title.setTitle('AHB-Tabellen - Anwendungshandbücher für Menschen');
  }

  onPruefiChange(pruefi: string): void {
    this.form.controls.pruefi.setValue(pruefi);
    this.navigateOnceVersionIsKnown = !this.form.controls.formatVersion.value;
    this.onClickSubmit();
  }

  onFormatVersionChange(formatVersion: string): void {
    this.form.controls.formatVersion.setValue(formatVersion);
    // Both headers (desktop and mobile) report the version, so navigate only for the first one.
    if (this.navigateOnceVersionIsKnown) {
      this.navigateOnceVersionIsKnown = false;
      this.onClickSubmit();
    }
  }

  onClickSubmit() {
    if (!this.form.valid) {
      this.form.markAllAsTouched();
      return;
    }
    this.router.navigate(['/ahb', this.form.value.formatVersion, this.form.value.pruefi]);
  }
}
