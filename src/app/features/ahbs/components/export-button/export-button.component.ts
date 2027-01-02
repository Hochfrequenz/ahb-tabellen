import { Component, Input, ChangeDetectionStrategy, inject } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { AhbService } from '../../../../core/api';
import { firstValueFrom, map, Observable } from 'rxjs';

export type ExportFormat = 'xlsx' | 'csv' | 'json';

@Component({
  selector: 'app-export-button',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './export-button.component.html',
})
export class ExportButtonComponent {
  private ahbService = inject(AhbService);

  @Input() formatVersion!: string;
  @Input() pruefi!: string;

  readonly formats: ExportFormat[] = ['xlsx', 'csv', 'json'];

  async export(format: ExportFormat): Promise<void> {
    const blob = await firstValueFrom(this.load(format));

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AHB_${this.formatVersion}_${this.pruefi}.${format}`;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  private load(format: ExportFormat): Observable<Blob> {
    const params = { 'format-version': this.formatVersion, pruefi: this.pruefi, format };
    switch (format) {
      case 'xlsx':
        return this.ahbService.getAhb$VndOpenxmlformatsOfficedocumentSpreadsheetmlSheet(params);
      case 'csv':
        return this.ahbService.getAhb$Csv(params);
      case 'json':
        return this.ahbService
          .getAhb$Json(params)
          .pipe(map(ahb => new Blob([JSON.stringify(ahb, null, 2)], { type: 'application/json' })));
    }
  }
}
