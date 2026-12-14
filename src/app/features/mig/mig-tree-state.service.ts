import { Injectable, computed, signal } from '@angular/core';
import { MigNode } from '../../core/api';

/** Expanded and selected nodes of one MIG tree; provided by the page, shared by all tree nodes. */
@Injectable()
export class MigTreeState {
  /** The top-level nodes of the tree shown. */
  readonly roots = signal<MigNode[]>([]);
  readonly expanded = signal<ReadonlySet<MigNode>>(new Set());
  readonly selected = signal<MigNode | null>(null);
  /** The tree item last focused; see {@link tabStop}. */
  readonly focused = signal<MigNode | null>(null);

  private readonly parents = computed(() => {
    const parents = new Map<MigNode, MigNode>();
    const visit = (node: MigNode): void => {
      for (const child of node.children) {
        parents.set(child, node);
        visit(child);
      }
    };
    this.roots().forEach(visit);
    return parents;
  });

  /** The nodes on screen, top to bottom: the roots and the children of expanded nodes. */
  readonly visible = computed(() => {
    const expanded = this.expanded();
    const visible: MigNode[] = [];
    const visit = (list: MigNode[]): void => {
      for (const node of list) {
        visible.push(node);
        if (expanded.has(node)) visit(node.children);
      }
    };
    visit(this.roots());
    return visible;
  });

  /**
   * The one tree item in the tab order (roving tabindex): the focused one, or its nearest
   * visible ancestor once a collapse hid it, or the first item.
   */
  readonly tabStop = computed<MigNode | null>(() => {
    const visible = new Set(this.visible());
    let node = this.focused();
    while (node && !visible.has(node)) node = this.parents().get(node) ?? null;
    return node ?? this.roots()[0] ?? null;
  });

  toggle(node: MigNode): void {
    const next = new Set(this.expanded());
    if (!next.delete(node)) next.add(node);
    this.expanded.set(next);
  }

  /** Expand the given nodes in addition to the ones already open. */
  expand(nodes: Iterable<MigNode>): void {
    this.expanded.set(new Set([...this.expanded(), ...nodes]));
  }

  setExpanded(nodes: Iterable<MigNode>): void {
    this.expanded.set(new Set(nodes));
  }

  /**
   * Arrow keys, Home and End of the WAI-ARIA tree pattern, from `current` (default: the
   * {@link tabStop}): the item to move the focus to, or null if the key only opened or closed the
   * item (or there is nowhere to go); undefined for any other key.
   */
  navigate(key: string, current: MigNode | null = this.tabStop()): MigNode | null | undefined {
    if (!current) return undefined;
    const visible = this.visible();
    const i = visible.indexOf(current);
    const hasChildren = current.children.length > 0;
    const open = this.expanded().has(current);
    switch (key) {
      case 'ArrowDown':
        return visible[i + 1] ?? null;
      case 'ArrowUp':
        return visible[i - 1] ?? null;
      case 'Home':
        return visible[0] ?? null;
      case 'End':
        return visible[visible.length - 1] ?? null;
      case 'ArrowRight':
        if (!hasChildren) return null;
        if (!open) {
          this.toggle(current);
          return null;
        }
        return current.children[0];
      case 'ArrowLeft':
        if (hasChildren && open) {
          this.toggle(current);
          return null;
        }
        return this.parents().get(current) ?? null;
      default:
        return undefined;
    }
  }
}
