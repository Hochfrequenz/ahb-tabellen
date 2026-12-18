import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FooterComponent } from './footer.component';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

describe('FooterComponent', () => {
  let component: FooterComponent;
  let fixture: ComponentFixture<FooterComponent>;

  async function render(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(FooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function linkTexts(): (string | undefined)[] {
    return Array.from(fixture.nativeElement.querySelectorAll('p a') as NodeListOf<HTMLElement>).map(
      a => a.textContent?.trim()
    );
  }

  afterEach(() => {
    delete window.__APP_CONFIG__;
  });

  it('should create', async () => {
    await render();
    expect(component).toBeTruthy();
  });

  describe('without a configured website id', () => {
    it('hides the Reichweitenmessung link', async () => {
      await render();
      expect(linkTexts()).not.toContain('Reichweitenmessung');
      expect(fixture.nativeElement.textContent).not.toContain('Reichweitenmessung');
    });

    it('hides it for a blank website id, too', async () => {
      window.__APP_CONFIG__ = { umamiWebsiteId: '  ' };
      await render();
      expect(linkTexts()).not.toContain('Reichweitenmessung');
    });

    it('ends the centred line with MCP, GitHub, Datenschutz, Impressum', async () => {
      await render();
      expect(linkTexts().slice(-4)).toEqual(['MCP', 'GitHub', 'Datenschutz', 'Impressum']);
    });
  });

  describe('with a configured website id', () => {
    beforeEach(() => {
      window.__APP_CONFIG__ = { umamiWebsiteId: 'site-id' };
    });

    it('ends the centred line with MCP, GitHub, Datenschutz, Reichweitenmessung, Impressum', async () => {
      await render();
      expect(linkTexts().slice(-5)).toEqual([
        'MCP',
        'GitHub',
        'Datenschutz',
        'Reichweitenmessung',
        'Impressum',
      ]);
    });

    it('links the opt-out page of the reach measurement inside the app', async () => {
      await render();
      const link = Array.from(
        fixture.nativeElement.querySelectorAll('p a') as NodeListOf<HTMLAnchorElement>
      ).find(a => a.textContent?.trim() === 'Reichweitenmessung');
      expect(link?.getAttribute('href')).toBe('/reichweitenmessung');
    });
  });
});
