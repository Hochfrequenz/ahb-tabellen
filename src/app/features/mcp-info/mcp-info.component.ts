import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { CopyButtonComponent } from '../../shared/components/copy-button/copy-button.component';
import { CodeBlockComponent } from '../../shared/components/code-block/code-block.component';
import { TabsComponent } from '../../shared/components/tabs/tabs.component';
import {
  CURSOR_CLIENT_ID,
  GEMINI_CLIENT_ID,
  GEMINI_REDIRECT_URI,
  MCP_FAMILY,
  OWN_SLUG,
  ownMcpUrl,
} from '../../shared/mcp-family';
import { MCP_QUESTIONS } from '../../shared/mcp-questions';

/**
 * Clients shown on this page. Verified against this server, see Hochfrequenz/ahb-tabellen#1117
 * (comment of 2026-12-11: all four recognised again, login with Claude Code works).
 * Codex: verified on 2026-12-15 with Codex 0.177.4, Hochfrequenz/ahbicht-functions#818.
 * Cursor: verified on 2026-12-16 with Cursor 3.35.4 against AHB-Tabellen, Hochfrequenz/hf-apps-collection#111.
 * Gemini CLI: verified on 2026-12-17 with Gemini CLI 0.74.0 against AHB-Tabellen, Hochfrequenz/hf-apps-collection#110.
 * A client may only be added with a link to its verifying issue.
 */
export const MCP_CLIENTS = [
  'Claude',
  'Claude Code',
  'VS Code',
  'opencode',
  'Codex',
  'Cursor',
  'Gemini CLI',
] as const;

const OWN_PROD_URL = MCP_FAMILY.find(e => e.slug === OWN_SLUG)!.mcpUrl;

/**
 * Info page for connecting the MCP server to an AI assistant. Section order and wording are
 * shared by all apps of the family (see `MCP_FAMILY`).
 */
@Component({
  selector: 'app-mcp-info',
  standalone: true,
  imports: [RouterLink, FooterComponent, CopyButtonComponent, CodeBlockComponent, TabsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './mcp-info.component.html',
})
export class McpInfoComponent implements OnInit {
  private readonly title = inject(Title);

  readonly questions = MCP_QUESTIONS;
  readonly clients = MCP_CLIENTS;
  readonly family = MCP_FAMILY;
  readonly ownSlug = OWN_SLUG;
  readonly allTabs = MCP_CLIENTS;
  readonly ownTabs = MCP_CLIENTS;
  readonly activeAll = signal(0);
  readonly activeOwn = signal(0);

  /**
   * The MCP endpoint lives at `/mcp` on the same origin the app is served from, so this
   * is correct for whichever environment (stage/prod) the user is currently on.
   */
  readonly mcpUrl = ownMcpUrl();

  // The blocks below are bound strings so literal braces don't collide with Angular's template syntax.

  readonly claudeCodeAll = MCP_FAMILY.map(
    e => `claude mcp add --transport http ${e.slug} ${e.mcpUrl}`
  ).join('\n');

  readonly codexAll = MCP_FAMILY.map(e => `codex mcp add ${e.slug} --url ${e.mcpUrl}`).join('\n');

  readonly cursorAll = JSON.stringify(
    {
      mcpServers: Object.fromEntries(
        MCP_FAMILY.map(e => [e.slug, { url: e.mcpUrl, auth: { CLIENT_ID: CURSOR_CLIENT_ID } }])
      ),
    },
    null,
    2
  );

  readonly geminiAll = JSON.stringify(
    {
      mcpServers: Object.fromEntries(
        MCP_FAMILY.map(e => [
          e.slug,
          {
            httpUrl: e.mcpUrl,
            oauth: { enabled: true, clientId: GEMINI_CLIENT_ID, redirectUri: GEMINI_REDIRECT_URI },
          },
        ])
      ),
    },
    null,
    2
  );

  readonly vscodeAll = JSON.stringify(
    {
      servers: Object.fromEntries(MCP_FAMILY.map(e => [e.slug, { type: 'http', url: e.mcpUrl }])),
    },
    null,
    2
  );

  readonly opencodeAll = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: Object.fromEntries(
        MCP_FAMILY.map(e => [e.slug, { type: 'remote', url: e.mcpUrl, enabled: true }])
      ),
    },
    null,
    2
  );

  readonly claudeCodeOwn = `claude mcp add --transport http ${OWN_SLUG} ${this.mcpUrl}`;

  /**
   * Unlike the other clients, always the production URL: Codex ties its client identification to
   * the exact URL string and only the production URLs are registered, so an environment's own URL
   * (stage/preview) would fail with "Unknown client".
   */
  readonly codexOwn = `codex mcp add ${OWN_SLUG} --url ${OWN_PROD_URL}\ncodex mcp login ${OWN_SLUG}`;

  /**
   * Always the production URL, like Codex: the Cursor client id is only confirmed for the
   * production servers, so stage/preview must not get their own URL here.
   */
  readonly cursorOwn = JSON.stringify(
    { mcpServers: { [OWN_SLUG]: { url: OWN_PROD_URL, auth: { CLIENT_ID: CURSOR_CLIENT_ID } } } },
    null,
    2
  );

  /**
   * Always the production URL, like Cursor: the Gemini CLI client id is only confirmed for the
   * production servers, so stage/preview must not get their own URL here.
   */
  readonly geminiOwn = JSON.stringify(
    {
      mcpServers: {
        [OWN_SLUG]: {
          httpUrl: OWN_PROD_URL,
          oauth: { enabled: true, clientId: GEMINI_CLIENT_ID, redirectUri: GEMINI_REDIRECT_URI },
        },
      },
    },
    null,
    2
  );

  /** `.vscode/mcp.json` (or the user `mcp.json`). */
  readonly vscodeOwn = JSON.stringify(
    { servers: { [OWN_SLUG]: { type: 'http', url: this.mcpUrl } } },
    null,
    2
  );

  /** Ready-to-paste opencode config (opencode.json). */
  readonly opencodeConfig = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: { [OWN_SLUG]: { type: 'remote', url: this.mcpUrl, enabled: true } },
    },
    null,
    2
  );

  readonly opencodeAuth = `opencode mcp auth ${OWN_SLUG}`;

  ngOnInit(): void {
    this.title.setTitle('AHB-Tabellen - MCP-Integration');
  }
}
