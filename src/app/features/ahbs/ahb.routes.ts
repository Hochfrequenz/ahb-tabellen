import { Routes } from '@angular/router';
import { resolveFormatVersionGuard } from '../../guards/resolve-format-version.guard';

export const AHB_ROUTES: Routes = [
  {
    path: '',
    loadComponent: async () =>
      (await import('./views/ahb-landing-page/ahb-landing-page.component')).AhbLandingPageComponent,
  },
  {
    path: ':formatVersion/:pruefi',
    canActivate: [resolveFormatVersionGuard],
    loadComponent: async () =>
      (await import('./views/ahb-page/ahb-page.component')).AhbPageComponent,
  },
];
