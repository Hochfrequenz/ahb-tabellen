import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { CopyButtonComponent } from '../../shared/components/copy-button/copy-button.component';
import { CodeBlockComponent } from '../../shared/components/code-block/code-block.component';
import { TabsComponent } from '../../shared/components/tabs/tabs.component';
import { MCP_FAMILY, OWN_SLUG } from '../../shared/mcp-family';

/**
 * Clients shown on this page. Verified against this server, see Hochfrequenz/ahb-tabellen#1117
 * (comment of 2026-12-11: all four recognised again, login with Claude Code works).
 * A client may only be added with a link to its verifying issue.
 */
export const MCP_CLIENTS = ['Claude', 'Claude Code', 'VS Code', 'opencode'] as const;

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

  readonly clients = MCP_CLIENTS;
  readonly family = MCP_FAMILY;
  readonly ownSlug = OWN_SLUG;
  readonly allTabs = MCP_CLIENTS.map(c => `Alle fünf: ${c}`);
  readonly ownTabs = MCP_CLIENTS.map(c => `Dieser Server: ${c}`);
  readonly activeAll = signal(0);
  readonly activeOwn = signal(0);

  /**
   * The MCP endpoint lives at `/mcp` on the same origin the app is served from, so this
   * is correct for whichever environment (stage/prod) the user is currently on.
   */
  readonly mcpUrl = `${window.location.origin}/mcp`;

  // The blocks below are bound strings so literal braces don't collide with Angular's template syntax.

  /** Claude: one `name: url` line per family member. */
  readonly claudeAll = MCP_FAMILY.map(e => `${e.displayName}: ${e.mcpUrl}`).join('\n');

  readonly claudeCodeAll = MCP_FAMILY.map(
    e => `claude mcp add --transport http ${e.slug} ${e.mcpUrl}`
  ).join('\n');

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
