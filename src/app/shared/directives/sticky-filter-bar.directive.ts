import { Directive, ElementRef, OnDestroy, inject } from '@angular/core';

const OFFSET = '--comparison-filter-height';

/**
 * Sticky filter bar above the comparison table. The bar's height depends on the width and the
 * text size (its buttons wrap), so it is measured and handed to the table header, which sticks
 * right below it (`--comparison-filter-height`, set on the scroll area around the bar).
 *
 * In a low scroll area (short phone, large text) the bar would leave too little room for rows:
 * if it takes more than a sixth of that area it scrolls away and only the header sticks.
 */
@Directive({
  selector: '[appStickyFilterBar]',
  standalone: true,
})
export class StickyFilterBarDirective implements OnDestroy {
  private readonly bar = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private scrollArea: HTMLElement | null = null;
  private readonly resizeObserver = new ResizeObserver(() => this.update());

  ngAfterViewInit(): void {
    this.scrollArea = this.bar.parentElement;
    if (this.scrollArea) {
      // border-box: the padding grows with the text size too
      this.resizeObserver.observe(this.bar, { box: 'border-box' });
      this.resizeObserver.observe(this.scrollArea);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver.disconnect();
    this.scrollArea?.style.removeProperty(OFFSET);
  }

  private update(): void {
    if (!this.scrollArea) {
      return;
    }
    const height = this.bar.getBoundingClientRect().height;
    const sticks = height <= this.scrollArea.clientHeight / 6;
    // without `top` a sticky element only follows the horizontal scrolling
    this.bar.style.top = sticks ? '' : 'auto';
    this.scrollArea.style.setProperty(OFFSET, sticks ? `${height}px` : '0px');
  }
}
