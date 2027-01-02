import { Directive, ElementRef, inject } from '@angular/core';

/**
 * A place for the keyboard focus after "Erneut versuchen", whose button disappears. Its label is
 * only for the moment it has the focus: otherwise screen readers must not find it.
 */
@Directive({
  selector: '[appRetryFocusTarget]',
  standalone: true,
  host: {
    tabindex: '-1',
    'aria-hidden': 'true',
    '(focus)': 'expose()',
    '(blur)': 'hide()',
  },
})
export class RetryFocusTargetDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  expose(): void {
    this.element.removeAttribute('aria-hidden');
  }

  hide(): void {
    this.element.setAttribute('aria-hidden', 'true');
  }
}
