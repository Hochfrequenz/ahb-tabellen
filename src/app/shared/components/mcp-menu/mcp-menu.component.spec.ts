import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { McpMenuComponent } from './mcp-menu.component';
import { MCP_FAMILY, OWN_SLUG } from '../../mcp-family';
import { MCP_QUESTION_DEFAULT } from '../../mcp-questions';

@Component({ standalone: true, template: '' })
class DummyComponent {}

/** Only the clock is faked: promises and the router keep running. */
const FAKE_EXCEPT: (
  | 'nextTick'
  | 'setImmediate'
  | 'queueMicrotask'
  | 'setTimeout'
  | 'clearTimeout'
  | 'setInterval'
  | 'clearInterval'
  | 'requestAnimationFrame'
  | 'cancelAnimationFrame'
)[] = [
  'nextTick',
  'setImmediate',
  'queueMicrotask',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
];

describe('McpMenuComponent', () => {
  let fixture: ComponentFixture<McpMenuComponent>;
  let el: HTMLElement;
  let router: Router;
  let writeText: jest.Mock;

  const button = () => el.querySelector('button[aria-controls]') as HTMLButtonElement;
  const panel = () => el.querySelector('[role="dialog"]') as HTMLElement;
  const isOpen = () => !panel().hidden;

  async function create(url = '/search') {
    await TestBed.configureTestingModule({
      imports: [McpMenuComponent],
      providers: [provideRouter([{ path: '**', component: DummyComponent }])],
    }).compileComponents();
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(McpMenuComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    jest.useRealTimers();
    writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
  });

  afterEach(() => {
    fixture?.nativeElement.remove();
    jest.useRealTimers();
  });

  const open = () => {
    button().click();
    fixture.detectChanges();
  };

  it('shows the control with name, tooltip and the company ai icon', async () => {
    await create();
    expect(button().getAttribute('aria-label')).toBe('Mit KI-Agent verbinden');
    expect(button().getAttribute('title')).toBe('Mit KI-Agent verbinden');
    expect(button().textContent?.trim()).toBe('MCP');
    expect(button().querySelector('img')?.getAttribute('src')).toBe(
      'assets/companystylesheet/icons/ai.svg'
    );
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().getAttribute('aria-controls')).toBe(panel().id);
    expect(isOpen()).toBe(false);
  });

  it('opens and closes on click and mirrors aria-expanded', async () => {
    await create();
    open();
    expect(isOpen()).toBe(true);
    expect(button().getAttribute('aria-expanded')).toBe('true');
    open();
    expect(isOpen()).toBe(false);
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and returns the focus to the control', async () => {
    await create();
    open();
    (el.querySelector('a[href]') as HTMLElement).focus();
    el.querySelector('a[href]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    fixture.detectChanges();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(button());
  });

  it('closes on a press outside, not on a press inside', async () => {
    await create();
    open();
    panel().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(isOpen()).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(isOpen()).toBe(false);
  });

  it('closes on a route change', async () => {
    await create();
    open();
    await router.navigateByUrl('/ahb');
    fixture.detectChanges();
    expect(isOpen()).toBe(false);
  });

  it('has exactly three rows and no other text', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T12:00:00+01:00'), doNotFake: FAKE_EXCEPT });
    await create();
    open();
    expect(panel().querySelectorAll(':scope > div, :scope > nav').length).toBe(3);
    expect(panel().children.length).toBe(3);
    const rows = Array.from(panel().children).map(r =>
      (r.textContent ?? '').replace(/\s+/g, ' ').trim()
    );
    expect(rows).toEqual([
      `${window.location.origin}/mcp`,
      MCP_QUESTION_DEFAULT,
      'AHB-Tabellen · Fristenkalender · Bedingungsbaum · EBDEinrichten →',
    ]);
    expect(panel().querySelectorAll('h1,h2,h3,h4')).toHaveLength(0);
  });

  it('shows the own MCP URL and copies it', async () => {
    await create();
    open();
    expect(panel().querySelector('code')!.textContent).toBe(`${window.location.origin}/mcp`);
    const copy = panel().querySelectorAll('app-copy-button button')[0] as HTMLButtonElement;
    expect(copy.getAttribute('aria-label')).toBe('Kopieren');
    copy.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/mcp`);
    fixture.detectChanges();
    expect(copy.getAttribute('aria-label')).toBe('Kopiert');
  });

  it('builds the question from the page and copies exactly the displayed text', async () => {
    await create('/ahb/FV2410/11001');
    open();
    const shown = panel().querySelector('p')!.textContent!.trim();
    expect(shown).toBe('Was hat sich bei 11001 mit FV2410 geändert?');
    (panel().querySelectorAll('app-copy-button button')[1] as HTMLButtonElement).click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(shown);
  });

  it('uses the fallback question on a page without identifier and follows later pages', async () => {
    await create('/search');
    open();
    expect(panel().querySelector('p')!.textContent!.trim()).toBe(MCP_QUESTION_DEFAULT);
    await router.navigateByUrl('/compare/11002?fv-new=FV2504');
    fixture.detectChanges();
    open();
    expect(panel().querySelector('p')!.textContent!.trim()).toBe(
      'Was hat sich bei 11002 mit FV2504 geändert?'
    );
  });

  it('does not put a quote-carrying URL part into the question', async () => {
    await create('/ahb/FV2410/%2211001%22');
    open();
    expect(panel().querySelector('p')!.textContent!.trim()).toBe(MCP_QUESTION_DEFAULT);
  });

  describe('family row', () => {
    const entries = () => {
      const nav = panel().querySelector('nav[aria-label="MCP-Server der Familie"]')!;
      return Array.from(nav.querySelectorAll('p > span > a, p > span > span[aria-current]'));
    };

    it('before 2026-12-18 has four entries without MaKo-Prozesse, separators in between', async () => {
      jest.useFakeTimers({
        now: new Date('2026-12-17T23:59:59+01:00'),
        doNotFake: FAKE_EXCEPT,
      });
      await create();
      open();
      expect(entries().map(e => e.textContent!.trim())).toEqual([
        'AHB-Tabellen',
        'Fristenkalender',
        'Bedingungsbaum',
        'EBD',
      ]);
      const p = panel().querySelector('nav p')!;
      expect(p.querySelectorAll('[aria-hidden="true"]').length).toBe(3);
      expect(p.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'AHB-Tabellen · Fristenkalender · Bedingungsbaum · EBD'
      );
    });

    it('from 2026-12-18 has five entries in table order', async () => {
      jest.useFakeTimers({
        now: new Date('2026-12-18T00:00:00+01:00'),
        doNotFake: FAKE_EXCEPT,
      });
      await create();
      open();
      expect(entries().map(e => e.textContent!.trim())).toEqual(MCP_FAMILY.map(m => m.label));
      expect(panel().querySelector('nav p')!.querySelectorAll('[aria-hidden="true"]').length).toBe(
        4
      );
    });

    it('marks the own entry as current page, not a link; the others link to /mcp-info', async () => {
      jest.useFakeTimers({
        now: new Date('2026-12-20T12:00:00+01:00'),
        doNotFake: FAKE_EXCEPT,
      });
      await create();
      open();
      const own = MCP_FAMILY.find(m => m.slug === OWN_SLUG)!;
      const current = panel().querySelectorAll('[aria-current="page"]');
      expect(current.length).toBe(1);
      expect(current[0].tagName).toBe('SPAN');
      expect(current[0].textContent!.trim()).toBe(own.label);
      const links = Array.from(panel().querySelectorAll('nav p a'));
      expect(links.length).toBe(MCP_FAMILY.length - 1);
      for (const a of links) {
        const entry = MCP_FAMILY.find(m => m.label === a.textContent!.trim())!;
        expect(a.getAttribute('href')).toBe(entry.infoUrl);
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      }
    });

    it('links Einrichten → to the own /mcp-info in a new tab', async () => {
      await create();
      open();
      const a = Array.from(panel().querySelectorAll('nav > a')).find(
        x => x.textContent!.trim() === 'Einrichten →'
      )!;
      expect(a.getAttribute('href')).toBe('/mcp-info');
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    });
  });
});
