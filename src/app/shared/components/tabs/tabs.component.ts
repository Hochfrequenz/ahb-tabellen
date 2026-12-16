import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  model,
} from '@angular/core';

/**
 * Minimal accessible tabs: renders the tablist; the projected content is the single tabpanel
 * of the active tab (the parent switches its content on `active`).
 * Keys: Left/Right (wrapping), Home, End.
 */
@Component({
  selector: 'app-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div role="tablist" [attr.aria-label]="label()" class="flex flex-wrap gap-1">
      @for (tab of tabs(); track tab; let i = $index) {
        <button
          type="button"
          role="tab"
          [id]="idPrefix() + '-tab-' + i"
          [attr.aria-selected]="active() === i"
          [attr.aria-controls]="idPrefix() + '-panel'"
          [tabindex]="active() === i ? 0 : -1"
          (click)="active.set(i)"
          (keydown)="onKey($event)"
          class="rounded-lg px-3 py-1.5 text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-hf-weiches-schwarz md:text-sm"
          [class]="
            active() === i
              ? 'bg-hf-weiches-schwarz text-white'
              : 'bg-hf-grell-rose hover:bg-hf-dunkel-rose'
          ">
          {{ tab }}
        </button>
      }
    </div>
    <div
      role="tabpanel"
      [id]="idPrefix() + '-panel'"
      [attr.aria-labelledby]="idPrefix() + '-tab-' + active()"
      tabindex="0"
      class="mt-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-hf-weiches-schwarz">
      <ng-content />
    </div>
  `,
})
export class TabsComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly tabs = input.required<readonly string[]>();
  readonly label = input.required<string>();
  readonly idPrefix = input.required<string>();
  readonly active = model(0);

  onKey(event: KeyboardEvent): void {
    const count = this.tabs().length;
    const current = this.active();
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % count;
        break;
      case 'ArrowLeft':
        next = (current - 1 + count) % count;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.active.set(next);
    this.host.nativeElement.querySelector<HTMLElement>(`#${this.idPrefix()}-tab-${next}`)?.focus();
  }
}
