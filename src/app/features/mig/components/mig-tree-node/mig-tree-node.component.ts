import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  forwardRef,
  inject,
  input,
  output,
} from '@angular/core';
import { MigNode } from '../../../../core/api';
import { MigTreeState } from '../../mig-tree-state.service';

export const TYPE_LABELS: Record<MigNode['type'], string> = {
  segment_group: 'SG',
  segment: 'Seg',
  dataelementgroup: 'DEG',
  dataelement: 'DE',
  code: 'Code',
};

@Component({
  selector: 'app-mig-tree-node',
  standalone: true,
  // Recursive: explicit, so JIT (the unit tests) knows the element too.
  imports: [forwardRef(() => MigTreeNodeComponent)],
  templateUrl: './mig-tree-node.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MigTreeNodeComponent {
  readonly state = inject(MigTreeState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly node = input.required<MigNode>();
  readonly depth = input(0);
  /** Emitted with the node a user clicked, from any level below. */
  readonly picked = output<MigNode>();

  readonly typeLabels = TYPE_LABELS;
  readonly expanded = computed(() => this.state.expanded().has(this.node()));
  readonly selected = computed(() => this.state.selected() === this.node());

  select(): void {
    this.picked.emit(this.node());
  }

  /**
   * Keyboard on a tree item (WAI-ARIA tree pattern, roving tabindex): Up/Down to the previous/
   * next visible item, Right opens or goes to the first child, Left closes or goes to the
   * parent, Home/End to the first/last item, Enter/Space select.
   */
  onKeydown(event: KeyboardEvent): void {
    // Keys on a child item bubble through this one: that item handles them.
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); // Space must not scroll the page
      this.select();
      return;
    }
    const next = this.state.navigate(event.key, this.node());
    if (next === undefined) return;
    event.preventDefault();
    if (!next) return;
    this.state.focused.set(next);
    // The item may only now be rendered (Right into a just opened group): focus it after that.
    const tree = this.host.nativeElement.closest('[role="tree"]');
    afterNextRender(
      () => tree?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus(),
      { injector: this.injector }
    );
  }

  /** A click in this item's own row: the expander toggles, anywhere else selects. */
  onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    // Clicks in a child item bubble through this one: that item handles them.
    if (target.closest('[role="treeitem"]') !== event.currentTarget) return;
    if (target.closest('[data-expander]')) {
      this.state.toggle(this.node());
    } else {
      this.select();
    }
  }
}
