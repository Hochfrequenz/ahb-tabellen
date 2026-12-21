import { HeaderComponent } from './header.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';

describe('HeaderComponent', () => {
  let routerEvents: Subject<unknown>;

  beforeEach(() => {
    routerEvents = new Subject<unknown>();
    return MockBuilder(HeaderComponent)
      .provide(provideNoopAnimations())
      .provide({ provide: Router, useValue: { events: routerEvents.asObservable() } });
  });

  it('names the burger button "Menü"', () => {
    const fixture = MockRender(HeaderComponent);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      'button[aria-controls="mobile-menu"]'
    );
    expect(button.textContent?.trim()).toBe('Menü');
  });

  it('closes the open panel on Escape and returns focus to the burger button', () => {
    const fixture = MockRender(HeaderComponent);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      'button[aria-controls="mobile-menu"]'
    );
    fixture.componentInstance.toggleMobileMenu();
    fixture.detectChanges();
    expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.isMobileMenuOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('ignores Escape when the panel is closed', () => {
    const fixture = MockRender(HeaderComponent);
    const component = fixture.componentInstance;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.isMobileMenuOpen()).toBe(false);
  });

  it('closes the open panel on a completed navigation', () => {
    const fixture = MockRender(HeaderComponent);
    const component = fixture.componentInstance;
    component.toggleMobileMenu();
    fixture.detectChanges();

    routerEvents.next(new NavigationEnd(1, '/a', '/b'));
    fixture.detectChanges();

    expect(component.isMobileMenuOpen()).toBe(false);
  });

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
