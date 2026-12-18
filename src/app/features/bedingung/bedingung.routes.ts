import { Routes } from '@angular/router';
import { resolveBedingungFormatVersionGuard } from '../../guards/resolve-bedingung-format-version.guard';

export const BEDINGUNG_ROUTES: Routes = [
  {
    path: ':formatVersion/:format/:key',
    canActivate: [resolveBedingungFormatVersionGuard],
    loadComponent: async () =>
      (await import('./views/bedingung-page/bedingung-page.component')).BedingungPageComponent,
  },
];
