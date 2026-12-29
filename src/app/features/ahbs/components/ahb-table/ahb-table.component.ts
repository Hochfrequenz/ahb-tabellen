import {
  Component,
  ElementRef,
  Injector,
  NgZone,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
  inject,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Ahb, AhbMigLink, AhbMigLinks } from '../../../../core/api';
import {
  HighlightDirective,
  highlightPattern,
} from '../../../../shared/directives/highlight.directive';
import { environment } from '../../../../environments/environment';
import { IconLinkComponent } from '../../../../shared/components/icon-link/icon-link.component';
import { RouterLink } from '@angular/router';
import { getFormatFromPruefi } from '../../../../shared/utils/pruefi-format.utils';
import { ConditionTextPart, splitConditionKeys } from '../../../../shared/utils/condition-keys';
import { hasEbdData } from '../../../../shared/utils/ebd-format-versions';
import { RowGuide, hiddenRows, treeGuides } from '../../ahb-tree-guides';
import { MigElementDetailsComponent } from '../../../mig/components/mig-element-details/mig-element-details.component';

interface ExpandedState {
  [key: number]: boolean;
}

@Component({
  selector: 'app-ahb-table',
  standalone: true,
  imports: [HighlightDirective, IconLinkComponent, MigElementDetailsComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './ahb-table.component.html',
})
export class AhbTableComponent implements OnDestroy {
  private readonly elementRef = inject(ElementRef);

  header = viewChild<ElementRef>('header');

  lines = input.required<Ahb['lines']>();
  highlight = input<string | undefined>();
  formatVersion = input.required<string>();
  pruefi = input.required<string>();
  /** MIG element of each line; null hides the MIG column (feature off or no MIG data). */
  migLinks = input<AhbMigLinks | null>(null);
  /** `id_path` of the line the page was linked to (`?zeile=`). */
  linkedLine = input<string | undefined>();

  scrollToElement = output<{ element: HTMLElement; offsetY: number; behavior?: ScrollBehavior }>();

  private highlightSignal = computed(() => this.highlight());
  markIndex = signal(0);
  expandedRows = signal<ExpandedState>({});
  private lastHighlightText = signal<string | undefined>(undefined);

  readonly migByGuid = computed(
    () => new Map<string, AhbMigLink>((this.migLinks()?.links ?? []).map(l => [l.guid, l]))
  );
  /** The MIG column shows only when there is something to link. */
  readonly hasMig = computed(() => (this.migLinks()?.links.length ?? 0) > 0);
  /**
   * Segment group brackets left of the table, from each line's id_path (see ahb-tree-guides).
   * Part of the MIG demo, so behind the same feature flag.
   */
  readonly guides = computed<(RowGuide | null)[]>(() =>
    environment.enableMigView
      ? treeGuides(
          this.lines().map(l => ({
            idPath: l.id_path,
            isSegmentGroup: l.line_type === this.LINE_TYPE.SEGMENT_GROUP,
          }))
        )
      : []
  );
  readonly hasGuides = computed(() => this.guides().some(g => g !== null));
  /** Horizontal space per nesting level, in px. */
  readonly guideStep = 20;
  /** Length of the tick at a group's header row, in px. */
  readonly guideTick = 7;
  readonly guideWidth = computed(
    () => Math.max(1, ...this.guides().map(g => g?.brackets.length ?? 0)) * this.guideStep + 8
  );
  /**
   * Collapsed segment groups, by the id_path of their header row. The id_path carries the
   * qualifier, so `SG4>SG8+Z79>` and `SG4>SG8+ZH0>` collapse independently.
   */
  readonly collapsedGroups = signal<ReadonlySet<string>>(new Set());
  /** Rows hidden by collapsed groups, by row index. */
  readonly hiddenRows = computed(() => {
    const collapsed = this.collapsedGroups();
    if (collapsed.size === 0) return new Set<number>();
    const rows = new Set<number>();
    this.lines().forEach((line, i) => {
      if (line.id_path && collapsed.has(line.id_path)) rows.add(i);
    });
    return hiddenRows(this.guides(), rows);
  });
  /** Lines whose MIG details are open, by guid. */
  readonly openMig = signal<ReadonlySet<string>>(new Set());

  /** Row of the linked line; -1 without one. */
  readonly linkedRow = computed(() => {
    const linked = this.linkedLine();
    return linked ? this.lines().findIndex(l => l.id_path === linked) : -1;
  });
  /** Accessible names of the link controls, by row; computed once, not per change detection. */
  readonly lineLinkLabels = computed(() =>
    this.lines().map((line, row) => {
      const what = [
        line.segment_group_key,
        line.segment_code,
        line.data_element,
        line.value_pool_entry,
      ]
        .filter(Boolean)
        .join(' ');
      const label = `Link zu Zeile ${row + 1} kopieren${what ? `: ${what}` : ''}`;
      return row === this.linkedRow() ? `Verlinkte Zeile. ${label}` : label;
    })
  );
  /** Row whose link control last had the focus. */
  readonly focusedRow = signal<number | undefined>(undefined);
  /**
   * The only row whose link control is in the tab order, so that the table adds one Tab stop and
   * not one per line. Folded away, it moves up to the nearest visible row.
   */
  readonly tabRow = computed(() => {
    let row = this.focusedRow() ?? Math.max(this.linkedRow(), 0);
    while (row > 0 && this.hiddenRows().has(row)) row--;
    return row;
  });
  /** Outcome of the last "copy link", shown for a moment. */
  readonly copyState = signal<{ row: number; copied: boolean } | null>(null);
  private copyTimeout?: ReturnType<typeof setTimeout>;
  /** The search term the linked page was opened with: its hits are marked but not scrolled to. */
  private searchTermAtLink: string | undefined;
  /** The linked line the table last went to, and whether the user has acted since. */
  private scrolledTo: string | undefined;
  private userActed = false;
  private stopWatchingUser = new AbortController();
  private readonly zone = inject(NgZone);

  // max. string length of 'Bedingung/Hinweis' entries
  readonly COLLAPSE_LENGTH = 80;

  private readonly LINE_TYPE = {
    SEGMENT_GROUP: 'segment_group',
    SEGMENT: 'segment',
    CODE: 'code',
    DATA_ELEMENT: 'dataelement',
  } as const;

  private readonly LINE_STYLE = {
    THICK: 'border-t-4 border-hf-grell-rose',
    THIN: 'border-t-2 border-hf-grell-rose',
    THIN_DOTTED: 'border-t-2 border-hf-grell-rose border-dashed',
    GREEN: 'border-t-4 border-green-500',
    NONE: '',
  } as const;

  /** Bumped after folding re-rendered the rows, so the search hits are read again. */
  private readonly rowsRendered = signal(0);
  private readonly injector = inject(Injector);

  markElements = computed<HTMLElement[]>(() => {
    this.rowsRendered();
    const highlight = this.highlight();
    const nativeElement = this.elementRef.nativeElement;
    if (!highlight || !nativeElement) {
      return [];
    }
    return Array.from(nativeElement.querySelectorAll('mark'));
  });

  constructor() {
    // Watch for highlight changes to reset the index and auto-expand rows
    effect(() => {
      const highlight = this.highlight();
      const lastHighlight = this.lastHighlightText();

      if (highlight !== this.searchTermAtLink) {
        this.searchTermAtLink = undefined;
      }

      // Only run auto-expansion when the highlight text actually changes
      if (highlight && highlight !== lastHighlight) {
        this.lastHighlightText.set(highlight);
        // A new search must find its matches in collapsed groups too.
        this.collapsedGroups.set(new Set());
        this.markIndex.set(this.startIndex());
        this.autoExpandRowsWithMatches(highlight);
        setTimeout(() => this.applyCurrentMark());
      } else if (highlight && highlight === lastHighlight) {
        // If highlight text is the same, just reset index and apply current mark
        this.markIndex.set(this.startIndex());
        setTimeout(() => this.applyCurrentMark());
      }
    });

    // Bring the linked line into view, once it and the columns that change its height are there.
    effect(() => {
      const linked = this.linkedLine();
      const row = this.linkedRow();
      this.hasMig();
      if (!linked) return;
      untracked(() => {
        // A rerun for the same line (the MIG column arrived) must not take the user back to it.
        const newLink = linked !== this.scrolledTo;
        if (newLink) this.watchForUserAction();
        else if (this.userActed) return;
        this.scrolledTo = linked;
        this.searchTermAtLink = this.highlight();
        if (newLink) {
          this.markIndex.set(this.startIndex());
          this.elementRef.nativeElement
            .querySelector('mark.bg-orange-500')
            ?.classList.remove('bg-orange-500');
        }
        if (row < 0) return;
        this.focusedRow.set(undefined);
        this.collapsedGroups.set(new Set());
        afterNextRender(
          () => {
            this.scrollToLinkedLine();
            // A web font that arrives later changes the row heights.
            void document.fonts?.ready.then(() => {
              if (!this.userActed) this.scrollToLinkedLine();
            });
          },
          { injector: this.injector }
        );
      });
    });
  }

  ngOnDestroy(): void {
    this.userActed = true; // nothing left to scroll
    this.stopWatchingUser.abort();
    clearTimeout(this.copyTimeout);
  }

  /** Scrolling, clicking or typing anywhere on the page. `scroll` would include our own. */
  private watchForUserAction(): void {
    this.userActed = false;
    this.stopWatchingUser.abort();
    const watch = (this.stopWatchingUser = new AbortController());
    const acted = () => {
      this.userActed = true;
      watch.abort();
    };
    this.zone.runOutsideAngular(() => {
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'mousedown', 'keydown']) {
        document.addEventListener(type, acted, {
          capture: true,
          passive: true,
          signal: watch.signal,
        });
      }
    });
  }

  private scrollToLinkedLine(): void {
    const element = this.elementRef.nativeElement.querySelector('tr[aria-current]');
    if (!element) return;
    const headerHeight = this.header()?.nativeElement.getBoundingClientRect().height ?? 0;
    this.scrollToElement.emit({ element, offsetY: headerHeight + 8, behavior: 'auto' });
  }

  copyLineLink(row: number, idPath: string): void {
    const url = new URL(window.location.href);
    url.searchParams.set('zeile', idPath);
    const show = (copied: boolean) => {
      clearTimeout(this.copyTimeout);
      this.copyState.set({ row, copied });
      this.copyTimeout = setTimeout(() => this.copyState.set(null), 3000);
    };
    // No clipboard API outside a secure context.
    const written = navigator.clipboard?.writeText(url.href) ?? Promise.reject();
    written.then(
      () => show(true),
      () => show(false)
    );
  }

  /** Arrow keys, Home and End move between the link controls of the visible lines. */
  onLineLinkKeydown(event: KeyboardEvent): void {
    const controls: HTMLElement[] = Array.from(
      this.elementRef.nativeElement.querySelectorAll('[data-line-link]')
    );
    const current = controls.indexOf(event.target as HTMLElement);
    const next = {
      ArrowUp: current - 1,
      ArrowDown: current + 1,
      Home: 0,
      End: controls.length - 1,
    }[event.key];
    const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (next === undefined || modified) return;
    event.preventDefault();
    controls[next]?.focus();
  }

  resetMarkIndex() {
    this.searchTermAtLink = undefined;
    this.markIndex.set(0);
    this.applyCurrentMark();
  }

  getHighlight(): string | undefined {
    return this.highlightSignal();
  }

  nextResult() {
    this.searchTermAtLink = undefined;
    const marks = this.markElements();
    if (marks.length === 0) return;

    const index = this.markIndex();
    const nextIndex =
      index < 0 ? marks.filter(mark => this.rowOf(mark) <= this.linkedRow()).length : index + 1;
    this.markIndex.set(nextIndex % marks.length);
    this.applyCurrentMark();
  }

  previousResult() {
    this.searchTermAtLink = undefined;
    const marks = this.markElements();
    if (marks.length === 0) return;

    const index = this.markIndex();
    const after = index < 0 ? marks.filter(m => this.rowOf(m) < this.linkedRow()).length : index;
    this.markIndex.set((after - 1 + marks.length) % marks.length);
    this.applyCurrentMark();
  }

  /**
   * -1, on no hit, for the search term of a linked page: the user stands on the linked line, and
   * the first step goes to the hit after or before it (without that line: the first or last).
   */
  private startIndex(): number {
    return this.searchTermAtLink ? -1 : 0;
  }

  private rowOf(mark: HTMLElement): number {
    return Number(mark.closest('tr[data-row]')?.getAttribute('data-row'));
  }

  private applyCurrentMark() {
    const markElements = this.markElements();
    const currentIndex = this.markIndex();

    if (currentIndex < 0 || currentIndex >= markElements.length) {
      return;
    }

    // Update highlighting
    markElements.forEach(el => el.classList.remove('bg-orange-500'));
    const currentElement = markElements[currentIndex];
    currentElement.classList.add('bg-orange-500');

    // Notify parent component to scroll to this element
    if (currentElement && this.highlight() !== this.searchTermAtLink) {
      const headerHeight = this.header()?.nativeElement.getBoundingClientRect().height ?? 0;
      this.scrollToElement.emit({
        element: currentElement,
        offsetY: headerHeight + 20,
      });
    }
  }

  // determines each time the section_name changes to add a bold rule in ahb-table.component.html
  hasSectionNameChanged(currentIndex: number): boolean {
    if (currentIndex === 0) return false;
    const currentLine = this.lines()[currentIndex];
    const previousLine = this.lines()[currentIndex - 1];
    return currentLine.section_name !== previousLine.section_name;
  }

  private getLineStyle(currentLine: Ahb['lines'][0], previousLine: Ahb['lines'][0]): string {
    if (!previousLine) return this.LINE_STYLE.NONE;

    const currentType = currentLine.line_type;
    const previousType = previousLine.line_type;

    // Helper function to check if two lines have the same segment and data element
    const hasSameSegmentAndDataElement = (
      line1: Ahb['lines'][0],
      line2: Ahb['lines'][0]
    ): boolean => {
      return line1.segment_code === line2.segment_code && line1.data_element === line2.data_element;
    };

    // Group 1: Thick lines (major structural changes)
    if (
      // Change from segment_group to segment
      (previousType === this.LINE_TYPE.SEGMENT_GROUP && currentType === this.LINE_TYPE.SEGMENT) ||
      // Change from code to segment_group
      (previousType === this.LINE_TYPE.CODE && currentType === this.LINE_TYPE.SEGMENT_GROUP) ||
      // Change from code to segment
      (previousType === this.LINE_TYPE.CODE && currentType === this.LINE_TYPE.SEGMENT) ||
      // Change from data_element to segment_group
      (previousType === this.LINE_TYPE.DATA_ELEMENT &&
        currentType === this.LINE_TYPE.SEGMENT_GROUP) ||
      // Change from data_element to segment
      (previousType === this.LINE_TYPE.DATA_ELEMENT && currentType === this.LINE_TYPE.SEGMENT)
    ) {
      return this.LINE_STYLE.THICK;
    }

    // Group 2: Thin dotted lines (same type with same segment and data element)
    if (
      // Code to code with same segment and data element
      (previousType === this.LINE_TYPE.CODE &&
        currentType === this.LINE_TYPE.CODE &&
        hasSameSegmentAndDataElement(previousLine, currentLine)) ||
      // Data element to data element with same segment and data element
      (previousType === this.LINE_TYPE.DATA_ELEMENT &&
        currentType === this.LINE_TYPE.DATA_ELEMENT &&
        hasSameSegmentAndDataElement(previousLine, currentLine))
    ) {
      return this.LINE_STYLE.THIN_DOTTED;
    }

    // Group 3: Thin lines (minor structural changes)
    if (
      // Segment to data_element
      (previousType === this.LINE_TYPE.SEGMENT && currentType === this.LINE_TYPE.DATA_ELEMENT) ||
      // Segment to code
      (previousType === this.LINE_TYPE.SEGMENT && currentType === this.LINE_TYPE.CODE) ||
      // Code to code
      (previousType === this.LINE_TYPE.CODE && currentType === this.LINE_TYPE.CODE) ||
      // Code to data_element
      (previousType === this.LINE_TYPE.CODE && currentType === this.LINE_TYPE.DATA_ELEMENT) ||
      // Data element to data element
      (previousType === this.LINE_TYPE.DATA_ELEMENT &&
        currentType === this.LINE_TYPE.DATA_ELEMENT) ||
      // Data element to code
      (previousType === this.LINE_TYPE.DATA_ELEMENT && currentType === this.LINE_TYPE.CODE)
    ) {
      return this.LINE_STYLE.THIN;
    }

    return this.LINE_STYLE.NONE;
  }

  // determines the appropriate class for each row
  getRowClass(index: number): string {
    if (index === 0) return this.LINE_STYLE.NONE;

    const currentLine = this.lines()[index];
    const previousLine = this.lines()[index - 1];

    return this.getLineStyle(currentLine, previousLine);
  }

  isSegmentGroup(index: number): boolean {
    const currentLine = this.lines()[index];

    if (currentLine.line_type === this.LINE_TYPE.SEGMENT_GROUP) {
      return true;
    }

    return false;
  }

  generateBedingungsbaumDeepLink(expression: string): string {
    const encodedExpression = encodeURIComponent(expression);
    return `${environment.bedingungsbaumBaseUrl}/tree/?format=${getFormatFromPruefi(this.pruefi())}&format_version=${this.formatVersion()}&expression=${encodedExpression}`;
  }

  generateEbdDeepLink(ebdKey: string | null | undefined): string | null {
    if (!ebdKey || !hasEbdData(this.formatVersion())) {
      return null;
    }
    // EBD detection now happens in the backend (line.ebd_key); we only build the link.
    // e.g. https://ebd-stage.hochfrequenz.app/ebd/?formatversion=FV2504&ebd=E_0004
    return `${environment.ebdBaseUrl}/ebd/?formatversion=${this.formatVersion()}&ebd=${ebdKey}`;
  }

  /** One condition of the conditions column as text and key parts; see {@link splitConditionKeys}. */
  conditionParts(condition: string): ConditionTextPart[] {
    return splitConditionKeys(condition);
  }

  /**
   * Route of the page that shows where a key is used, in the detailed format of this AHB
   * (`UTILMDS`); null, and so no link, if the format of the Prüfidentifikator is unknown.
   */
  bedingungLink(key: string): string[] | null {
    const format = getFormatFromPruefi(this.pruefi());
    return format ? ['/bedingung', this.formatVersion(), format, key] : null;
  }

  // split before [<condition>] and remove empty strings
  addConditionLineBreaks(conditions: string): string[] {
    if (!conditions) return [];
    return conditions
      .split(/(?=\[\d+\])/)
      .map(s => s.trim())
      .filter(s => s);
  }

  toggleGroup(idPath: string): void {
    this.searchTermAtLink = undefined;
    const collapsed = new Set(this.collapsedGroups());
    if (!collapsed.delete(idPath)) {
      collapsed.add(idPath);
    }
    this.collapsedGroups.set(collapsed);
    this.afterRowsChanged();
  }

  /**
   * Folding adds or removes rows and their search hits: once they are rendered, count the hits
   * again. The current hit stays current (its index may have moved). If it was folded away, the
   * next hit after it that is still visible becomes current, else the first, and is marked and
   * scrolled to. Nothing to do without a search.
   */
  private afterRowsChanged(): void {
    if (!this.highlight()) return;
    const before = this.markElements();
    const current = before[this.markIndex()];
    const following = before.slice(this.markIndex() + 1);
    afterNextRender(
      () => {
        this.rowsRendered.update(n => n + 1);
        const marks = this.markElements();
        if (!current || marks.length === 0) return;
        const kept = marks.indexOf(current);
        if (kept >= 0) {
          this.markIndex.set(kept);
          return;
        }
        const next = following.find(m => marks.includes(m));
        this.markIndex.set(next ? marks.indexOf(next) : 0);
        this.applyCurrentMark();
      },
      { injector: this.injector }
    );
  }

  /** Rows of a group, header excluded, for the toggle's label. */
  groupSize(guide: RowGuide, row: number): number {
    return (guide.lastRow ?? row) - row;
  }

  toggleMig(guid: string): void {
    const open = new Set(this.openMig());
    if (!open.delete(guid)) {
      open.add(guid);
    }
    this.openMig.set(open);
  }

  toggleExpand(index: number) {
    this.searchTermAtLink = undefined;
    const currentState = this.expandedRows();
    const newState = {
      ...currentState,
      [index]: !currentState[index],
    };
    this.expandedRows.set(newState);

    // If there's an active search, re-apply highlighting to show/hide matches
    const highlight = this.highlight();
    if (highlight) {
      setTimeout(() => this.applyCurrentMark());
    }
  }

  isExpanded(index: number): boolean {
    return this.expandedRows()[index] || false;
  }

  // "mehr/weniger anzeigen" toggle for 'Bedingungen/Hinweise' column if len > COLLAPSE_LENGTH
  shouldShowToggle(conditions: string): boolean {
    if (!conditions) return false;
    const allConditions = this.addConditionLineBreaks(conditions);
    return allConditions.length > 1;
  }

  getDisplayText(conditions: string, rowIndex: number): string {
    if (!conditions) return '';
    const allConditions = this.addConditionLineBreaks(conditions);

    if (this.isExpanded(rowIndex)) {
      return conditions;
    }

    return allConditions[0];
  }

  /**
   * Auto-expands rows that have search matches in their collapsed content
   */
  private autoExpandRowsWithMatches(highlightText: string): void {
    const pattern = highlightPattern(highlightText);
    const currentExpandedState = this.expandedRows();
    const newExpandedState = { ...currentExpandedState };

    this.lines().forEach((line, index) => {
      if (!line.conditions || this.isExpanded(index) || !this.shouldShowToggle(line.conditions)) {
        return;
      }
      // Only a match in the collapsed content, none in the displayed text, expands the row.
      const displayedText = this.getDisplayText(line.conditions, index);
      if (displayedText.search(pattern) === -1 && line.conditions.search(pattern) !== -1) {
        newExpandedState[index] = true;
      }
    });

    // Only update if there are changes to avoid unnecessary re-renders
    if (JSON.stringify(currentExpandedState) !== JSON.stringify(newExpandedState)) {
      this.expandedRows.set(newExpandedState);
    }
  }
}
