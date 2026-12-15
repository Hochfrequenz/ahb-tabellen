import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { isMakoProzesseLive } from '../solutions-footer/solutions-footer.component';
import { MCP_FAMILY, OWN_SLUG } from '../../mcp-family';
import { mcpQuestionForUrl } from '../../mcp-questions';

const LABEL = 'Mit KI-Agent verbinden';
const LINK_RING =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-hf-weiches-schwarz';
/** What a press may hand the focus to. A press on anything else returns it to the control. */
const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';

/**
 * The "MCP" control of the header and its panel (Hochfrequenz/hf-apps-collection#72): the MCP
 * address, one question about what is on screen, the family. A non-modal dialog: the focus stays
 * on the control and Tab moves into the panel. Closes on Escape (focus returns to the control),
 * on a press outside and on navigation. The question is built here and copied by the reader;
 * nothing sends it anywhere.
 */
@Component({
  selector: 'app-mcp-menu',
  standalone: true,
  imports: [CopyButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './mcp-menu.component.html',
  host: { class: 'ml-auto shrink-0 sm:relative lg:ms-2', '(keydown.escape)': 'onEscape($event)' },
})
export class McpMenuComponent {
  private readonly router = inject(Router);
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  readonly label = LABEL;
  readonly linkRing = LINK_RING;
  readonly ownSlug = OWN_SLUG;
  readonly panelId = 'mcp-menu-panel';
  readonly open = signal(false);
  readonly mcpUrl = `${window.location.origin}/mcp`;
  readonly infoPath = '/mcp-info';

  /** Read when the panel opens, so the question follows the page the reader is on. */
  question = mcpQuestionForUrl(this.router.url);

  constructor() {
    this.router.events
      .pipe(
        filter(e => e instanceof NavigationStart),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe(() => this.open.set(false));
  }

  /** The family as the panel shows it: MaKo-Prozesse only from its go-live date. */
  family() {
    const live = isMakoProzesseLive(new Date());
    return MCP_FAMILY.filter(m => live || m.slug !== 'mako-prozesse');
  }

  toggle(): void {
    if (!this.open()) this.question = mcpQuestionForUrl(this.router.url);
    this.open.update(o => !o);
  }

  onEscape(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    this.open.set(false);
    this.button().nativeElement.focus();
  }

  // pointerdown, not click: iOS Safari sends no click for a tap on something not clickable.
  @HostListener('document:pointerdown', ['$event'])
  onPointerDown(event: PointerEvent): void {
    if (!this.open()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && this.root.nativeElement.contains(target)) return;
    this.open.set(false);
    if (target?.closest(FOCUSABLE)) return;
    event.preventDefault();
    this.button().nativeElement.focus();
  }

  // Focus moving on to anything outside closes it (relatedTarget is null when it goes nowhere).
  onFocusOut(event: FocusEvent): void {
    if (
      this.open() &&
      event.relatedTarget instanceof Node &&
      !this.root.nativeElement.contains(event.relatedTarget)
    ) {
      this.open.set(false);
    }
  }
}
