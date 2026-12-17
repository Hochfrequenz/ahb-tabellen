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

  it('puts the desktop login/logout button last in the bar, after the MCP control', () => {
    const fixture = MockRender(HeaderComponent);
    const nav: HTMLElement = fixture.nativeElement.querySelector('nav');
    const mcp = nav.querySelector('app-mcp-menu') as HTMLElement;
    const login = nav.querySelector('app-login-button') as HTMLElement;
    expect(mcp.compareDocumentPosition(login) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The desktop instance (the nav does not contain the mobile menu's second one) is the last child of its
    // wrapper, and the wrapper is a direct child of the nav, visible from lg up and hidden below.
    const wrapper = login.parentElement as HTMLElement;
    expect(login.nextElementSibling).toBeNull();
    expect(wrapper.parentElement).toBe(nav);
    expect(wrapper.classList.contains('lg:flex')).toBe(true);
    expect(wrapper.classList.contains('hidden')).toBe(true);
    // Only the burger (lg:hidden) may follow the login wrapper; nothing visible from lg up.
    let sibling = login.parentElement?.nextElementSibling ?? null;
    while (sibling) {
      expect(sibling.classList.contains('lg:hidden')).toBe(true);
      sibling = sibling.nextElementSibling;
    }
  });
});
