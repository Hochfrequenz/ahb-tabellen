import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { umamiConfiguredGuard } from './umami-configured.guard';

describe('umamiConfiguredGuard', () => {
  const dummyUrlTree = {} as UrlTree;
  let mockRouter: { createUrlTree: jest.Mock };

  const runGuard = () =>
    TestBed.runInInjectionContext(() =>
      umamiConfiguredGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)
    );

  beforeEach(() => {
    mockRouter = { createUrlTree: jest.fn().mockReturnValue(dummyUrlTree) };
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: mockRouter }],
    });
  });

  afterEach(() => {
    delete window.__APP_CONFIG__;
  });

  it('allows activation when a website id is configured', () => {
    window.__APP_CONFIG__ = { umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c' };
    expect(runGuard()).toBe(true);
    expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
  });

  it('redirects to the start page without a website id', () => {
    expect(runGuard()).toBe(dummyUrlTree);
    expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/']);
  });

  it.each(['   ', 'site-id', 'TODO'])(
    'redirects to the start page when the website id is "%s", which is not a UUID',
    id => {
      window.__APP_CONFIG__ = { umamiWebsiteId: id };
      expect(runGuard()).toBe(dummyUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/']);
    }
  );
});
