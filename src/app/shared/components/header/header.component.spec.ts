import { HeaderComponent } from './header.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

describe('HeaderComponent', () => {
  beforeEach(() => MockBuilder(HeaderComponent).provide(provideNoopAnimations()));

  it('should render', () => {
    const fixture = MockRender(HeaderComponent);
    const html = ngMocks.formatHtml(fixture);
    expect(html).toContain('app-icon-logo');
  });

  it('has the MCP control exactly once, outside the desktop and the mobile wrapper', () => {
    const fixture = MockRender(HeaderComponent);
    const menus = fixture.nativeElement.querySelectorAll('app-mcp-menu');
    expect(menus.length).toBe(1);
    expect(menus[0].parentElement.tagName).toBe('NAV');
  });
});
