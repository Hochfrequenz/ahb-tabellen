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

    it.each(['  ', 'site-id', 'TODO'])(
      'hides it for the website id "%s", which is not a UUID',
      async id => {
        window.__APP_CONFIG__ = { umamiWebsiteId: id };
        await render();
        expect(linkTexts()).not.toContain('Reichweitenmessung');
      }
    );

    it('ends the centred line with Impressum', async () => {
      await render();
      expect(linkTexts().at(-1)).toBe('Impressum');
    });

    it('wraps every separator, hidden below sm and from screen readers', async () => {
      await render();
      const line: HTMLElement = fixture.nativeElement.querySelector('p');
      const looseText = Array.from(line.childNodes).filter(
        node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
      );
      expect(looseText).toEqual([]);
      const separators = Array.from(line.children).filter(child =>
        ['-', '|'].includes(child.textContent?.trim() ?? '')
      );
      expect(separators).toHaveLength(8);
      for (const separator of separators) {
        expect(separator.getAttribute('aria-hidden')).toBe('true');
        expect(separator.classList).toContain('max-sm:hidden');
      }
    });

    it('keeps every item of more than one word from breaking below sm', async () => {
      await render();
      const line: HTMLElement = fixture.nativeElement.querySelector('p');
      // Links are single words; all other items except the separators hold a phrase.
      const phrases = Array.from(line.children).filter(
        child => child.tagName !== 'A' && !child.hasAttribute('aria-hidden')
      );
      expect(phrases).toHaveLength(5);
      for (const phrase of phrases) {
        expect(phrase.className).toMatch(/(^| )(max-sm:)?whitespace-nowrap( |$)/);
      }
    });
  });

  describe('with a configured website id', () => {
    beforeEach(() => {
      window.__APP_CONFIG__ = { umamiWebsiteId: '0b7e4a3c-1d2f-4e5a-9b6c-7d8e9f0a1b2c' };
    });

    it('shows the Reichweitenmessung link and still ends with Impressum', async () => {
      await render();
      expect(linkTexts()).toContain('Reichweitenmessung');
      expect(linkTexts().at(-1)).toBe('Impressum');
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
