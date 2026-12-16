import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/** Icon-only button that copies `text` to the clipboard and shows a check for about 2 s. */
@Component({
  selector: 'app-copy-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button
      type="button"
      (click)="copy()"
      [attr.aria-label]="copied() ? 'Kopiert' : 'Kopieren'"
      class="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-hf-grell-rose transition-colors hover:bg-hf-dunkel-rose focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-hf-weiches-schwarz focus-visible:ring-offset-2">
      @if (copied()) {
        <svg
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true">
          <path d="M5 13l4 4L19 7" />
        </svg>
      } @else {
        <svg
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V6a2 2 0 0 1 2-2h9" />
        </svg>
      }
    </button>
  `,
})
export class CopyButtonComponent {
  readonly text = input.required<string>();
  readonly copied = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.copied.set(true);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard API unavailable (e.g. non-secure context): silently ignore.
    }
  }
}
