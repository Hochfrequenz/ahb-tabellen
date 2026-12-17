import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { McpInfoComponent } from './mcp-info.component';
import { routes } from '../../app.routes';
import { CURSOR_CLIENT_ID, MCP_FAMILY, OWN_SLUG } from '../../shared/mcp-family';
import { MCP_QUESTIONS } from '../../shared/mcp-questions';

// Literals on purpose: a typo in the shared constants must fail here.
const GEMINI_CLIENT_ID = 'tpc_nghn67UJpqKMKyipVULuX3';
const GEMINI_REDIRECT_URI = 'http://localhost:7777/oauth/callback';

const QUESTIONS = [
  'Was hat sich bei 55001 mit der aktuellen Formatversion geändert?',
  'Welche Segmente sind bei 55001 Muss-Felder?',
  'In welchen Prüfidentifikatoren wird die Bedingung [4] verwendet?',
];

describe('McpInfoComponent', () => {
  let component: McpInfoComponent;
  let fixture: ComponentFixture<McpInfoComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [McpInfoComponent],
      // The embedded <app-footer> pulls in version/datenstand displays that inject HttpClient.
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(McpInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('derives the MCP endpoint URL from the current origin', () => {
    expect(component.mcpUrl).toBe(`${window.location.origin}/mcp`);
    expect(el.textContent).toContain(`${window.location.origin}/mcp`);
  });

  it('shows the login line once and the headings in order', () => {
    const text = el.textContent ?? '';
    expect(text).toContain(
      'Beim ersten Verbinden öffnet sich eine Anmeldung mit deinem Konto für diese App.'
    );
    const headings = Array.from(el.querySelectorAll('h2')).map(h => h.textContent?.trim());
    expect(headings).toEqual(['Fragen', 'Server-Adresse', 'Einrichtung', 'Alle fünf']);
  });

  it('shows exactly three question rows, verbatim, each with one copy button', async () => {
    expect(MCP_QUESTIONS).toEqual(QUESTIONS);
    const rows = Array.from(el.querySelectorAll('[data-testid="mcp-question-rows"] li'));
    expect(rows.length).toBe(3);
    expect(rows.map(r => r.querySelector('span')!.textContent)).toEqual(QUESTIONS);
    expect(el.querySelectorAll('[data-testid="mcp-question-rows"] app-copy-button').length).toBe(3);
    expect(rows.every(r => r.querySelector('code') === null)).toBe(true);
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    for (const [i, r] of rows.entries()) {
      writeText.mockClear();
      r.querySelector('button')!.click();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith(QUESTIONS[i]);
    }
  });

  it('shows no MCP tool names', () => {
    const text = el.textContent ?? '';
    for (const name of [
      'search_processes',
      'get_process',
      'Werkzeuge',
      'list_',
      'get_ahb',
      'search_',
    ]) {
      expect(text).not.toContain(name);
    }
  });

  it('contains neither ChatGPT nor registration', () => {
    const html = el.innerHTML;
    expect(html).not.toMatch(/ChatGPT/i);
    expect(html).not.toMatch(/registration/i);
  });

  it('renders the family row from MCP_FAMILY with the own entry as aria-current', () => {
    const row = el.querySelector('[data-testid="mcp-family-row"]') as HTMLElement;
    const labels = Array.from(row.querySelectorAll('a, span[aria-current]')).map(n =>
      n.textContent?.trim()
    );
    expect(labels).toEqual(MCP_FAMILY.map(e => e.label));

    const current = row.querySelectorAll('[aria-current="page"]');
    expect(current.length).toBe(1);
    expect(current[0].tagName).toBe('SPAN');
    const own = MCP_FAMILY.find(e => e.slug === OWN_SLUG)!;
    expect(current[0].textContent?.trim()).toBe(own.label);

    const links = Array.from(row.querySelectorAll('a'));
    expect(links.length).toBe(MCP_FAMILY.length - 1);
    for (const a of links) {
      const entry = MCP_FAMILY.find(e => e.infoUrl === a.getAttribute('href'));
      expect(entry).toBeDefined();
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(row.textContent).not.toContain('Einrichten');
  });

  it('generates the "Alle fünf" blocks from MCP_FAMILY', () => {
    const switchTab = (i: number) => {
      const tab = el.querySelectorAll('[role="tablist"]')[1].querySelectorAll('[role="tab"]')[i];
      (tab as HTMLElement).click();
      fixture.detectChanges();
      return el.querySelectorAll('[role="tabpanel"]')[1].querySelector('pre')?.textContent ?? '';
    };
    switchTab(0);
    const rows = Array.from(el.querySelectorAll('[data-testid="mcp-claude-rows"] li'));
    expect(rows.length).toBe(5);
    expect(rows.map(r => r.querySelector('code')!.textContent)).toEqual(
      MCP_FAMILY.map(e => e.mcpUrl)
    );
    expect(rows.every(r => r.querySelectorAll('app-copy-button').length === 1)).toBe(true);
    expect(el.querySelectorAll('[role="tabpanel"]')[1].querySelector('pre')).toBeNull();
    const code = switchTab(1);
    const vscode = switchTab(2);
    const opencode = switchTab(3);
    const codex = switchTab(4);
    const cursor = switchTab(5);
    const gemini = switchTab(6);
    for (const e of MCP_FAMILY) {
      expect(code).toContain(`claude mcp add --transport http ${e.slug} ${e.mcpUrl}`);
      expect(vscode).toContain(e.mcpUrl);
      expect(opencode).toContain(e.mcpUrl);
    }
    expect(codex.split('\n')).toEqual(
      MCP_FAMILY.map(e => `codex mcp add ${e.slug} --url ${e.mcpUrl}`)
    );
    expect(codex).not.toContain('login');
    expect(JSON.parse(cursor)).toEqual({
      mcpServers: Object.fromEntries(
        MCP_FAMILY.map(e => [e.slug, { url: e.mcpUrl, auth: { CLIENT_ID: CURSOR_CLIENT_ID } }])
      ),
    });
    expect(Object.keys(JSON.parse(cursor).mcpServers)).toEqual(MCP_FAMILY.map(e => e.slug));
    expect(JSON.parse(gemini)).toEqual({
      mcpServers: Object.fromEntries(
        MCP_FAMILY.map(e => [
          e.slug,
          {
            httpUrl: e.mcpUrl,
            oauth: { enabled: true, clientId: GEMINI_CLIENT_ID, redirectUri: GEMINI_REDIRECT_URI },
          },
        ])
      ),
    });
    expect(Object.keys(JSON.parse(gemini).mcpServers)).toEqual(MCP_FAMILY.map(e => e.slug));
    expect(JSON.parse(vscode).servers['ebd']).toEqual({
      type: 'http',
      url: 'https://ebd.hochfrequenz.app/mcp',
    });
    expect(JSON.parse(opencode)).toMatchObject({
      $schema: 'https://opencode.ai/config.json',
      mcp: { ebd: { type: 'remote', enabled: true } },
    });
  });

  it('has one copy button per code block, each copying exactly its block text', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    let blocks = 0;
    for (const list of [1, 0]) {
      for (let i = 0; i < 7; i++) {
        const tab = el.querySelectorAll('[role="tablist"]')[list].querySelectorAll('[role="tab"]')[
          i
        ];
        (tab as HTMLElement).click();
        fixture.detectChanges();
        const panel = el.querySelectorAll('[role="tabpanel"]')[list];
        const codeBlocks = Array.from(panel.querySelectorAll('app-code-block'));
        if (i === 0)
          expect(codeBlocks.length).toBe(0); // Claude: rows / URL box, no code block
        else expect(codeBlocks.length).toBeGreaterThan(0);
        expect(panel.querySelectorAll('pre').length).toBe(codeBlocks.length);
        for (const cb of codeBlocks) {
          const buttons = cb.querySelectorAll('app-copy-button button');
          expect(buttons.length).toBe(1);
          writeText.mockClear();
          (buttons[0] as HTMLButtonElement).click();
          await Promise.resolve();
          expect(writeText).toHaveBeenCalledWith(cb.querySelector('pre')!.textContent);
          blocks++;
        }
      }
    }
    expect(blocks).toBe(6 + 1 + 5 + 1);
  });

  it('has the seven tab labels in both lists and exactly seven Anleitung links', () => {
    const lists = Array.from(el.querySelectorAll('[role="tablist"]'));
    expect(lists.map(l => l.getAttribute('aria-label'))).toEqual(['Einrichtung', 'Alle fünf']);
    for (const l of lists) {
      expect(
        Array.from(l.querySelectorAll('[role="tab"]')).map(t => t.textContent?.trim())
      ).toEqual(['Claude', 'Claude Code', 'VS Code', 'opencode', 'Codex', 'Cursor', 'Gemini CLI']);
    }
    const anleitung: string[] = [];
    for (let i = 0; i < 7; i++) {
      (lists[0].querySelectorAll('[role="tab"]')[i] as HTMLElement).click();
      fixture.detectChanges();
      const panel = el.querySelectorAll('[role="tabpanel"]')[0];
      const external = Array.from(panel.querySelectorAll('a[href^="http"]'));
      expect(external.length).toBe(1);
      expect(external[0].textContent?.trim()).toBe('Anleitung');
      anleitung.push(external[0].getAttribute('href')!);
    }
    expect(anleitung[4]).toBe('https://developers.openai.com/codex/mcp');
    expect(anleitung[5]).toBe('https://cursor.com/docs/mcp');
    expect(anleitung[6]).toBe('https://geminicli.com/docs/tools/mcp-server/');
    expect(anleitung.some(h => h.includes('modelcontextprotocol.io'))).toBe(false);
    (lists[1].querySelectorAll('[role="tab"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[role="tabpanel"]')[1].querySelectorAll('a').length).toBe(0);
    const family = el.querySelector('[data-testid="mcp-family-row"]')!;
    const other = Array.from(el.querySelectorAll('a[href^="http"]')).filter(
      a => !family.contains(a) && a.textContent?.trim() !== 'Anleitung'
    );
    expect(other.filter(a => !a.closest('app-footer')).length).toBe(0);
  });

  it('shows exactly the two Codex commands for this server in the setup tab', () => {
    (
      el.querySelectorAll('[role="tablist"]')[0].querySelectorAll('[role="tab"]')[4] as HTMLElement
    ).click();
    fixture.detectChanges();
    const panel = el.querySelectorAll('[role="tabpanel"]')[0];
    const blocks = Array.from(panel.querySelectorAll('pre'));
    // The test host (localhost) stands in for stage/preview: Codex must still get the production URL.
    const prodUrl = MCP_FAMILY.find(e => e.slug === OWN_SLUG)!.mcpUrl;
    expect(prodUrl).not.toBe(component.mcpUrl);
    expect(blocks.length).toBe(1);
    expect(blocks[0].textContent).toBe(
      `codex mcp add ${OWN_SLUG} --url ${prodUrl}\ncodex mcp login ${OWN_SLUG}`
    );
    expect(panel.textContent).toContain('ohne abschließenden Schrägstrich');
    expect(panel.innerHTML).not.toMatch(/oauth|callback/i);
  });

  it('shows the Cursor config for this server in the setup tab, with the production URL', () => {
    (
      el.querySelectorAll('[role="tablist"]')[0].querySelectorAll('[role="tab"]')[5] as HTMLElement
    ).click();
    fixture.detectChanges();
    const panel = el.querySelectorAll('[role="tabpanel"]')[0];
    const blocks = Array.from(panel.querySelectorAll('pre'));
    // The test host (localhost) stands in for stage/preview: Cursor must still get the production URL.
    const prodUrl = MCP_FAMILY.find(e => e.slug === OWN_SLUG)!.mcpUrl;
    expect(prodUrl).not.toBe(component.mcpUrl);
    expect(blocks.length).toBe(1);
    expect(JSON.parse(blocks[0].textContent!)).toEqual({
      mcpServers: { [OWN_SLUG]: { url: prodUrl, auth: { CLIENT_ID: CURSOR_CLIENT_ID } } },
    });
    expect(panel.textContent).toContain('~/.cursor/mcp.json');
    expect(panel.textContent).toContain('Danach in den Cursor-Einstellungen unter MCP anmelden.');
  });

  it('shows the Gemini CLI config for this server in the setup tab, with the production URL', () => {
    (
      el.querySelectorAll('[role="tablist"]')[0].querySelectorAll('[role="tab"]')[6] as HTMLElement
    ).click();
    fixture.detectChanges();
    const panel = el.querySelectorAll('[role="tabpanel"]')[0];
    const blocks = Array.from(panel.querySelectorAll('pre'));
    // The test host (localhost) stands in for stage/preview: Gemini CLI must still get the production URL.
    const prodUrl = MCP_FAMILY.find(e => e.slug === OWN_SLUG)!.mcpUrl;
    expect(prodUrl).not.toBe(component.mcpUrl);
    expect(blocks.length).toBe(1);
    expect(JSON.parse(blocks[0].textContent!)).toEqual({
      mcpServers: {
        [OWN_SLUG]: {
          httpUrl: prodUrl,
          oauth: { enabled: true, clientId: GEMINI_CLIENT_ID, redirectUri: GEMINI_REDIRECT_URI },
        },
      },
    });
    expect(panel.textContent).toContain('~/.gemini/settings.json');
    expect(panel.textContent).toContain(`/mcp auth ${OWN_SLUG}`);
    expect(panel.textContent).toContain('Disabled');
  });

  it('puts the own URL with a copy button in the Claude setup tab', () => {
    (
      el.querySelectorAll('[role="tablist"]')[0].querySelectorAll('[role="tab"]')[0] as HTMLElement
    ).click();
    fixture.detectChanges();
    const panel = el.querySelectorAll('[role="tabpanel"]')[0];
    expect(panel.textContent).toContain(`${window.location.origin}/mcp`);
    expect(panel.querySelectorAll('app-copy-button').length).toBe(1);
  });

  it('switches tabs with the arrow, Home and End keys', () => {
    const tabs = Array.from(
      el.querySelectorAll('[role="tablist"]')[1].querySelectorAll('[role="tab"]')
    ) as HTMLElement[];
    const press = (i: number, key: string) => {
      tabs[i].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    press(0, 'ArrowRight');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    press(1, 'End');
    expect(tabs[6].getAttribute('aria-selected')).toBe('true');
    press(6, 'ArrowRight');
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    press(0, 'ArrowLeft');
    expect(tabs[6].getAttribute('aria-selected')).toBe('true');
    press(6, 'Home');
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });
});

describe('mcp routes', () => {
  it('redirects /mcp-integration to /mcp-info, both public', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/mcp-integration');
    expect(TestBed.inject(Router).url).toBe('/mcp-info');
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(McpInfoComponent);
    const info = routes.find(r => r.path === 'mcp-info');
    const old = routes.find(r => r.path === 'mcp-integration');
    expect(info?.canActivate).toBeUndefined();
    expect(old?.canActivate).toBeUndefined();
  });
});
