import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Title } from '@angular/platform-browser';
import { PRIVACY_POLICY_URL, ReichweitenmessungComponent } from './reichweitenmessung.component';
import { UMAMI_DISABLED_KEY } from '../../core/analytics/umami';

describe('ReichweitenmessungComponent', () => {
  let fixture: ComponentFixture<ReichweitenmessungComponent>;
  let el: HTMLElement;

  async function render(): Promise<void> {
    // The route guard only lets the page render while a website id is configured.
    window.__APP_CONFIG__ ??= { umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c' };
    await TestBed.configureTestingModule({
      imports: [ReichweitenmessungComponent],
      // The embedded <app-footer> pulls in version/datenstand displays that inject HttpClient.
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(ReichweitenmessungComponent);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  function query(testId: string): HTMLElement | null {
    return el.querySelector(`[data-testid="${testId}"]`);
  }

  afterEach(() => {
    localStorage.removeItem(UMAMI_DISABLED_KEY);
    delete window.__APP_CONFIG__;
  });

  it('sets the page title', async () => {
    await render();
    expect(TestBed.inject(Title).getTitle()).toBe('AHB-Tabellen - Reichweitenmessung');
  });

  it('shows the measurement as active by default', async () => {
    await render();
    expect(query('umami-status')?.textContent).toContain('aktiviert');
    expect(query('umami-toggle')?.textContent).toContain('deaktivieren');
  });

  it('opts out and back in through the toggle', async () => {
    await render();

    query('umami-toggle')!.click();
    fixture.detectChanges();
    expect(localStorage.getItem(UMAMI_DISABLED_KEY)).toBe('1');
    expect(query('umami-status')?.textContent).toContain('deaktiviert');
    expect(query('umami-toggle')?.textContent).toContain('aktivieren');

    query('umami-toggle')!.click();
    fixture.detectChanges();
    expect(localStorage.getItem(UMAMI_DISABLED_KEY)).toBeNull();
    expect(query('umami-status')?.textContent).toContain('aktiviert');
  });

  it('reflects an earlier opt-out', async () => {
    localStorage.setItem(UMAMI_DISABLED_KEY, '1');
    await render();
    expect(query('umami-status')?.textContent).toContain('deaktiviert');
  });

  it('no longer carries a "not configured in this environment" note', async () => {
    await render();
    expect(query('umami-not-configured')).toBeNull();
    expect(el.textContent).not.toContain('nicht eingeschaltet');
  });

  it('links the privacy policy the footer links', async () => {
    await render();
    const link = Array.from(el.querySelectorAll<HTMLAnchorElement>('a')).find(
      a => a.textContent?.trim() === 'Datenschutzerklärung'
    );
    expect(link?.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(PRIVACY_POLICY_URL).toBe('https://www.hochfrequenz.de/datenschutz/');
  });
});
