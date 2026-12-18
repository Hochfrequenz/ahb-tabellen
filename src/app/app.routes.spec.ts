import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideLocationMocks } from '@angular/common/testing';
import { of } from 'rxjs';
import { routes } from './app.routes';
import { AuthFacade } from './core/auth/auth.facade';

describe('app routes', () => {
  function createRouter(isAuthenticated = true): Router {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideLocationMocks(),
        // Guards resolve through the facade, so this decides whether they let a route through.
        { provide: AuthFacade, useValue: { isAuthenticated$: of(isAuthenticated) } },
      ],
    });
    return TestBed.inject(Router);
  }

  afterEach(() => TestBed.resetTestingModule());

  describe('the retired /login chooser', () => {
    it('redirects to the landing page', async () => {
      const router = createRouter();
      await router.navigateByUrl('/login');
      expect(router.url).toBe('/');
    });

    it('carries ?target= across the redirect, so an old bookmark still lands the user right', async () => {
      const router = createRouter();
      await router.navigateByUrl('/login?target=%2Fahb%2FUTILMD');
      expect(router.url).toBe('/?target=%2Fahb%2FUTILMD');
    });

    it('no longer loads a component of its own', () => {
      const login = routes.find(route => route.path === 'login');
      expect(login).toMatchObject({ redirectTo: '', pathMatch: 'full' });
      expect(login?.loadComponent).toBeUndefined();
    });
  });

  describe('a guarded deep link, while signed out', () => {
    it('lands on the landing page carrying the original route as ?target=', async () => {
      const router = createRouter(false);
      await router.navigateByUrl('/ahb/FV2504/11042');
      // The landing CTAs read this back, so losing it here would silently strip deep links.
      expect(router.url).toBe('/?target=%2Fahb%2FFV2504%2F11042');
    });

    it('keeps the query string of the original route inside the target', async () => {
      const router = createRouter(false);
      await router.navigateByUrl('/search?q=UTILMD');
      expect(router.url).toBe('/?target=%2Fsearch%3Fq%3DUTILMD');
    });
  });

  describe('the opt-out page of the reach measurement', () => {
    afterEach(() => {
      delete window.__APP_CONFIG__;
    });

    it('is reachable while signed out when a website id is configured', async () => {
      window.__APP_CONFIG__ = { umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c' };
      const router = createRouter(false);
      await router.navigateByUrl('/reichweitenmessung');
      expect(router.url).toBe('/reichweitenmessung');
    });

    it('is reachable while signed in when a website id is configured', async () => {
      window.__APP_CONFIG__ = { umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c' };
      const router = createRouter(true);
      await router.navigateByUrl('/reichweitenmessung');
      expect(router.url).toBe('/reichweitenmessung');
    });

    it('redirects to the start page without a website id', async () => {
      const router = createRouter(false);
      await router.navigateByUrl('/reichweitenmessung');
      expect(router.url).toBe('/');
    });
  });

  describe('the Bedingung page', () => {
    it('lands on the landing page while signed out, keeping the link and its filter as target', async () => {
      const router = createRouter(false);
      await router.navigateByUrl('/bedingung/current/UTILMDS/931?pruefi=55001');
      expect(router.url).toBe('/?target=%2Fbedingung%2Fcurrent%2FUTILMDS%2F931%3Fpruefi%3D55001');
    });
  });
});
