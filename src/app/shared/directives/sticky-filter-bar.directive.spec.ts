import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StickyFilterBarDirective } from './sticky-filter-bar.directive';

class CapturingResizeObserver {
  static instances: CapturingResizeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;

  constructor(private readonly callback: ResizeObserverCallback) {
    CapturingResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(): void {}

  disconnect(): void {
    this.disconnected = true;
  }

  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

@Component({
  standalone: true,
  imports: [StickyFilterBarDirective],
  template: `<div class="scroller">
    @if (shown()) {
      <div appStickyFilterBar>bar</div>
    }
  </div>`,
})
class HostComponent {
  shown = signal(true);
}

describe('StickyFilterBarDirective', () => {
  let originalResizeObserver: typeof ResizeObserver;
  let fixture: ComponentFixture<HostComponent>;
  let scroller: HTMLElement;
  let bar: HTMLElement;

  beforeEach(() => {
    originalResizeObserver = globalThis.ResizeObserver;
    CapturingResizeObserver.instances = [];
    globalThis.ResizeObserver = CapturingResizeObserver as unknown as typeof ResizeObserver;

    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    scroller = fixture.nativeElement.querySelector('.scroller');
    bar = scroller.querySelector('div')!;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });

  /** jsdom has no layout: give both boxes a height and let the observer report it. */
  function resize(barHeight: number, scrollerHeight: number): void {
    bar.getBoundingClientRect = () => ({ height: barHeight }) as DOMRect;
    Object.defineProperty(scroller, 'clientHeight', { value: scrollerHeight, configurable: true });
    CapturingResizeObserver.instances[0].trigger();
  }

  const offset = () => scroller.style.getPropertyValue('--comparison-filter-height');

  it('watches the bar and the scroll area around it', () => {
    expect(CapturingResizeObserver.instances[0].observed).toEqual([bar, scroller]);
  });

  it('gives the table header the real height of the bar, also after it wraps', () => {
    resize(48, 600);
    expect(offset()).toBe('48px');

    resize(88.5, 600);
    expect(offset()).toBe('88.5px');
    expect(bar.style.top).toBe('');
  });

  it('lets the bar scroll away when it takes more than a sixth of the scroll area', () => {
    resize(88, 481);
    expect(offset()).toBe('0px');
    expect(bar.style.top).toBe('auto');

    resize(88, 658);
    expect(offset()).toBe('88px');
    expect(bar.style.top).toBe('');
  });

  it('cleans up when the bar goes away', () => {
    resize(88, 658);
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();

    expect(CapturingResizeObserver.instances[0].disconnected).toBe(true);
    expect(offset()).toBe('');
  });
});
