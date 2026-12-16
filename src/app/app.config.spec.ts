import { TestBed } from '@angular/core/testing';
import { AuthConfigService } from '@auth0/auth0-angular';
import { appConfig } from './app.config';
import { AuthFacade } from './core/auth/auth.facade';

describe('appConfig', () => {
  it('keeps the Auth0 session across tabs and reloads', () => {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        // The app initializer would otherwise start the real MSAL client.
        { provide: AuthFacade, useValue: { initializeMsal: () => Promise.resolve() } },
      ],
    });
    const config = TestBed.inject(AuthConfigService);
    expect(config.useRefreshTokens).toBe(true);
    expect(config.cacheLocation).toBe('localstorage');
  });
});
