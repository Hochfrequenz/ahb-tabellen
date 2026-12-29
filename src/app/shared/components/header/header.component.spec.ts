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

  describe('focus when the panel closes', () => {
    const burgerOf = (root: HTMLElement) =>
      root.querySelector('button[aria-controls="mobile-menu"]') as HTMLButtonElement;
    const panelOf = (root: HTMLElement) => root.querySelector('#mobile-menu') as HTMLElement;

    const open = () => {
      const fixture = MockRender(HeaderComponent);
      fixture.componentInstance.toggleMobileMenu();
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      return {
        fixture,
        burger: burgerOf(root),
        panel: panelOf(root),
        inPanel: panelOf(root).querySelector('.feature-switcher') as HTMLElement,
      };
    };

    const navigate = (url: string) => routerEvents.next(new NavigationEnd(1, url, url));

    it('moves from inside the panel to the burger button on a navigation', () => {
      const { fixture, burger, inPanel } = open();
      inPanel.focus();
      const focus = jest.spyOn(burger, 'focus');

      navigate('/ahb/FV2604/55169');
      fixture.detectChanges();

      expect(document.activeElement).toBe(burger);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    });

    it('stays where the user has moved it outside the panel', () => {
      const { fixture } = open();
      const outside = document.body.appendChild(document.createElement('button'));
      outside.focus();

      navigate('/ahb/FV2604/55169');
      fixture.detectChanges();

      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(false);
      expect(document.activeElement).toBe(outside);
      outside.remove();
    });

    it('keeps the panel open and the focus when only the search term changes', () => {
      const { fixture, inPanel } = open();
      navigate('/ahb/FV2604/55168?zeile=SG4');
      fixture.componentInstance.toggleMobileMenu();
      inPanel.focus();

      for (const url of ['?query=M&zeile=SG4', '?query=Mu&zeile=SG4', '?zeile=SG4']) {
        navigate('/ahb/FV2604/55168' + url);
      }
      fixture.detectChanges();

      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);
      expect(document.activeElement).toBe(inPanel);
    });

    it('keeps the panel open on the first letter typed after the page load', () => {
      const { fixture, inPanel } = open();
      inPanel.focus();

      // the mocked router is at '/', and nothing has navigated since the header was created
      navigate('/?query=M');
      fixture.detectChanges();

      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(true);
      expect(document.activeElement).toBe(inPanel);
    });

    it('closes the panel when another query parameter changes', () => {
      const { fixture } = open();
      navigate('/compare/55001?fv-old=FV2504');
      fixture.componentInstance.toggleMobileMenu();

      navigate('/compare/55001?fv-old=FV2510');

      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(false);
    });

    it('stays in the page on Escape', () => {
      const { fixture } = open();
      const outside = document.body.appendChild(document.createElement('button'));
      outside.focus();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(fixture.componentInstance.isMobileMenuOpen()).toBe(false);
      expect(document.activeElement).toBe(outside);
      outside.remove();
    });

    it('makes the closed panel inert, so that Tab does not enter it', () => {
      const { fixture, panel } = open();
      expect(panel.hasAttribute('inert')).toBe(false);

      fixture.componentInstance.toggleMobileMenu();
      fixture.detectChanges();

      expect(panel.hasAttribute('inert')).toBe(true);
    });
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
