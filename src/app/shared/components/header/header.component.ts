import {
  Component,
  signal,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  inject,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { IconLogoComponent } from '../icon-logo/icon-logo.component';
import { LoginButtonComponent } from '../login-button/login-button.component';
import { FeatureSwitcherComponent } from '../feature-switcher/feature-switcher.component';
import { McpMenuComponent } from '../mcp-menu/mcp-menu.component';
import { trigger, state, style, transition, animate } from '@angular/animations';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    RouterLink,
    IconLogoComponent,
    LoginButtonComponent,
    FeatureSwitcherComponent,
    McpMenuComponent,
  ],
  templateUrl: './header.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  animations: [
    trigger('expandCollapse', [
      state(
        'closed',
        style({ height: '0px', opacity: 0, overflow: 'hidden', transform: 'translateY(-4px)' })
      ),
      state(
        'open',
        style({ height: '*', opacity: 1, overflow: 'hidden', transform: 'translateY(0)' })
      ),
      transition('closed => open', animate('280ms cubic-bezier(0.4, 0.0, 0.2, 1)')),
      transition('open => closed', animate('220ms cubic-bezier(0.4, 0.0, 0.2, 1)')),
    ]),
  ],
})
export class HeaderComponent {
  private readonly router = inject(Router);
  private readonly burgerButton = viewChild<ElementRef<HTMLButtonElement>>('burgerButton');

  private readonly header = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mobilePanel = viewChild<ElementRef<HTMLElement>>('mobilePanel');

  private readonly mcpMenu = viewChild(McpMenuComponent);

  isMobileMenuOpen = signal(false);

  private page = withoutSearchTerm(this.router.url);

  constructor() {
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(event => this.closeMobileMenuOnNavigation(event.urlAfterRedirects));
  }

  toggleMobileMenu(): void {
    this.isMobileMenuOpen.update(current => !current);
  }

  /**
   * One Escape closes one thing. The header is created before the MCP menu, so its document listener runs
   * first; it therefore yields while the MCP panel is open and lets that one close first.
   */
  @HostListener('document:keydown.escape', ['$event'])
  closeMobileMenuOnEscape(event: Event): void {
    if (!this.isMobileMenuOpen() || event.defaultPrevented || this.mcpMenu()?.open()) {
      return;
    }
    event.preventDefault();
    this.isMobileMenuOpen.set(false);
    const active = document.activeElement;
    if (active === document.body || this.header.nativeElement.contains(active)) {
      this.focusBurgerButton();
    }
  }

  /**
   * The search field writes its term into the URL while the user types, so a change of `query` alone
   * leaves the menu open. Closing makes the panel inert, so the focus has to leave it first.
   */
  private closeMobileMenuOnNavigation(url: string): void {
    const previousPage = this.page;
    this.page = withoutSearchTerm(url);
    if (!this.isMobileMenuOpen() || this.page === previousPage) {
      return;
    }
    if (this.mobilePanel()?.nativeElement.contains(document.activeElement)) {
      this.focusBurgerButton();
    }
    this.isMobileMenuOpen.set(false);
  }

  private focusBurgerButton(): void {
    this.burgerButton()?.nativeElement.focus({ preventScroll: true });
  }
}

function withoutSearchTerm(url: string): string {
  const parsed = new URL(url, 'http://localhost');
  parsed.searchParams.delete('query');
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
