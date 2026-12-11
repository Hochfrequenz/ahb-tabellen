import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { McpInfoComponent } from './mcp-info.component';

describe('McpInfoComponent', () => {
  let component: McpInfoComponent;
  let fixture: ComponentFixture<McpInfoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [McpInfoComponent],
      // The embedded <app-footer> pulls in version/datenstand displays that inject HttpClient.
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(McpInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('derives the MCP endpoint URL from the current origin', () => {
    expect(component.mcpUrl).toBe(`${window.location.origin}/mcp`);
  });

  it('renders the endpoint URL and links to the tool manuals', () => {
    const html = (fixture.nativeElement as HTMLElement).innerHTML;
    expect(html).toContain(`${window.location.origin}/mcp`);
    expect(html).toContain('modelcontextprotocol.io/docs/tutorials/use-remote-mcp-server');
    expect(html).toContain('code.visualstudio.com/docs/copilot/chat/mcp-servers');
    expect(html).toContain('opencode.ai/docs/mcp-servers');
    expect(html).toContain('help.openai.com/en/articles/12584461');
    expect(html).toContain('developers.openai.com/codex/mcp');
    expect(html).toContain(`codex mcp add ahb-tabellen --url ${window.location.origin}/mcp`);
  });
});
