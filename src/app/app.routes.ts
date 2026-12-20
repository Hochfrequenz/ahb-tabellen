import { Routes } from '@angular/router';
import { AuthGuard } from './guards/auth.guard';
import { pruefiComparisonEnabledGuard } from './guards/pruefi-comparison-enabled.guard';
import { migViewEnabledGuard } from './guards/mig-view-enabled.guard';
import { umamiConfiguredGuard } from './guards/umami-configured.guard';

export const routes: Routes = [
  {
    path: 'features',
    loadChildren: async () =>
      (await import('./features/feature-selection/feature-selection.routes'))
        .FEATURE_SELECTION_ROUTES,
    canActivate: [AuthGuard],
  },
  {
    path: 'ahb',
    loadChildren: async () => (await import('./features/ahbs/ahb.routes')).AHB_ROUTES,
    canActivate: [AuthGuard],
  },
  {
    path: 'bedingung',
    loadChildren: async () =>
      (await import('./features/bedingung/bedingung.routes')).BEDINGUNG_ROUTES,
    canActivate: [AuthGuard],
  },
  {
    path: 'compare',
    loadChildren: async () =>
      (await import('./features/comparison/comparison.routes')).COMPARISON_ROUTES,
    canActivate: [AuthGuard],
  },
  {
    path: 'compare-pruefis',
    loadChildren: async () =>
      (await import('./features/pruefi-comparison/pruefi-comparison.routes'))
        .PRUEFI_COMPARISON_ROUTES,
    canActivate: [AuthGuard, pruefiComparisonEnabledGuard],
  },
  {
    path: 'mig',
    loadChildren: async () => (await import('./features/mig/mig.routes')).MIG_ROUTES,
    canActivate: [AuthGuard, migViewEnabledGuard],
  },
  {
    path: '',
    loadChildren: async () =>
      (await import('./features/landingpage/landingpage.routes')).LANDINGPAGE_ROUTES,
  },
  {
    path: 'search',
    loadChildren: async () => (await import('./features/search/search.routes')).SEARCH_ROUTES,
    canActivate: [AuthGuard],
  },
  {
    path: 'mcp-info',
    loadComponent: async () =>
      (await import('./features/mcp-info/mcp-info.component')).McpInfoComponent,
  },
  { path: 'mcp-integration', redirectTo: 'mcp-info', pathMatch: 'full' },
  {
    // Opt-out page of the reach measurement. Public on purpose: opting out must not need a login.
    // Only exists while a Umami website id is configured; otherwise redirects to the start page.
    path: 'reichweitenmessung',
    loadComponent: async () =>
      (await import('./features/reichweitenmessung/reichweitenmessung.component'))
        .ReichweitenmessungComponent,
    canActivate: [umamiConfiguredGuard],
  },
  {
    // Retired: the provider choice now lives on the landing page. Kept as a redirect so existing
    // bookmarks still resolve — Angular carries queryParams across a redirect, so ?target= rides
    // along and the landing CTAs can still honour it.
    path: 'login',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'auth/msal-callback',
    loadComponent: async () =>
      (await import('./features/auth/msal-callback.component')).MsalCallbackComponent,
  },
];
