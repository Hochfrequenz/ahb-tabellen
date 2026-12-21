import { HeaderComponent } from './header.component';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { McpMenuComponent } from '../mcp-menu/mcp-menu.component';
import { FeatureSwitcherComponent } from '../feature-switcher/feature-switcher.component';

describe('HeaderComponent', () => {
  let routerEvents: Subject<unknown>;

  beforeEach(() => {
    routerEvents = new Subject<unknown>();
    return MockBuilder(HeaderComponent)
      .keep(FeatureSwitcherComponent)
      .keep(McpMenuComponent)
      .provide(provideNoopAnimations())
      .provide({ provide: Router, useValue: { events: routerEvents.asObservable(), url: '/' } });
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
    expect(document.activeElement).not.toBe(
      fixture.nativeElement.querySelector('button[aria-controls="mobile-menu"]')
    );
  });

  it('leaves the panel open and focus alone when Escape is already defaultPrevented', () => {
    const fixture = MockRender(HeaderComponent);
    const burger: HTMLButtonElement = fixture.nativeElement.querySelector(
      'button[aria-controls="mobile-menu"]'
    );
    fixture.componentInstance.toggleMobileMenu();
    fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    event.preventDefault();
    document.dispatchEvent(event);
    expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);
    expect(document.activeElement).not.toBe(burger);
  });

  it('marks the Escape it handled as defaultPrevented', () => {
    const fixture = MockRender(HeaderComponent);
    fixture.componentInstance.toggleMobileMenu();
    fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  describe('with the real feature switcher and MCP menu', () => {
    const escape = () =>
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });

    it('closes only the feature switcher dropdown inside the panel on one Escape', () => {
      const fixture = MockRender(HeaderComponent);
      fixture.componentInstance.toggleMobileMenu();
      fixture.detectChanges();
      const switcherEl: HTMLElement = fixture.nativeElement.querySelector(
        '#mobile-menu app-feature-switcher'
      );
      const switcher = ngMocks.findInstance(
        '#mobile-menu app-feature-switcher',
        FeatureSwitcherComponent
      );
      switcher.isDropdownOpen = true;

      switcherEl.dispatchEvent(escape());
      fixture.detectChanges();

      expect(switcher.isDropdownOpen).toBe(false);
      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);
    });

    it('closes the MCP panel first and the burger panel on the next Escape', () => {
      const fixture = MockRender(HeaderComponent);
      const mcp = ngMocks.findInstance(McpMenuComponent);
      const burger: HTMLButtonElement = fixture.nativeElement.querySelector(
        'button[aria-controls="mobile-menu"]'
      );
      fixture.componentInstance.toggleMobileMenu();
      mcp.open.set(true);
      fixture.detectChanges();

      document.dispatchEvent(escape());
      fixture.detectChanges();
      expect(mcp.open()).toBe(false);
      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);
      expect(document.activeElement).not.toBe(burger);

      document.dispatchEvent(escape());
      fixture.detectChanges();
      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(false);
      expect(document.activeElement).toBe(burger);
    });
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
