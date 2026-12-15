import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { combineLatest, distinctUntilChanged, map } from 'rxjs';
import { getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';

import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FormatVersionSelectComponent } from '../../../ahbs/components/format-version-select/format-version-select.component';
import { MigNode, MigService, MigSummary, MigTree } from '../../../../core/api';
import { MigTreeState } from '../../mig-tree-state.service';
import {
  MigTreeNodeComponent,
  TYPE_LABELS,
} from '../../components/mig-tree-node/mig-tree-node.component';
import {
  STATUS_LABELS,
  TYPE_NAMES,
  expandableNodes,
  indexMigTree,
  nodeAtPath,
  sampleMessage,
} from '../../mig-tree';

@Component({
  selector: 'app-mig-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    HeaderComponent,
    FormatVersionSelectComponent,
    MigTreeNodeComponent,
  ],
  providers: [MigTreeState],
  templateUrl: './mig-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MigPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly migService = inject(MigService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  readonly state = inject(MigTreeState);

  readonly statusLabels = STATUS_LABELS;
  readonly typeLabels = TYPE_LABELS;
  readonly typeNames = TYPE_NAMES;

  readonly formatVersionControl = new FormControl<string>('', { nonNullable: true });
  readonly formatVersion = signal('');
  readonly format = signal('');
  readonly version = signal('');

  readonly migs = signal<MigSummary[]>([]);
  readonly tree = signal<MigTree | null>(null);
  readonly loading = signal(false);
  /** The MIG list's and the tree's errors apart, so loading (or dropping) a tree keeps the list's. */
  private readonly listError = signal('');
  private readonly treeError = signal('');
  readonly error = computed(() => this.listError() || this.treeError());
  readonly tab = signal<'tree' | 'sample'>('tree');
  readonly linkCopied = signal(false);

  readonly selectedMigKey = computed(() => `${this.format()}|${this.version()}`);
  readonly index = computed(() => indexMigTree(this.tree()?.nodes ?? []));
  readonly sample = computed(() => sampleMessage(this.tree()?.nodes ?? []));
  readonly selectedLocation = computed(() => {
    const node = this.state.selected();
    return node ? this.index().get(node) : undefined;
  });

  /** The MIG shown (or being loaded), normalised: what pick() and navigate() put into the URL. */
  private loadedTree: { formatVersion: string; format: string; version: string } | null = null;
  /** Key of the latest tree request; answers for any other key are stale. */
  private treeRequest = '';
  /** Node of the latest route, selected once the tree is there. */
  private requestedNode = '';
  private loadedListFormatVersion = '';

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(
        map(([params, query]) => ({
          formatVersion: params.get('formatVersion') ?? '',
          format: params.get('format') ?? '',
          version: query.get('version') ?? '',
          node: query.get('node') ?? '',
        })),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(p => this.onRoute(p));

    this.formatVersionControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(fv => {
        if (fv && fv !== this.formatVersion()) {
          this.navigate(fv, '', '', '');
        }
      });
  }

  /**
   * Whether the route names the MIG already shown. A route without version means the MIG's
   * default version, i.e. the one loaded for it: a deep link without `version` must not reload
   * the tree once a click has added the version to the URL.
   */
  private isLoaded(formatVersion: string, format: string, version: string): boolean {
    const t = this.loadedTree;
    return (
      t !== null &&
      t.formatVersion === formatVersion &&
      t.format === format &&
      (version === '' || version === t.version)
    );
  }

  private onRoute(p: {
    formatVersion: string;
    format: string;
    version: string;
    node: string;
  }): void {
    const formatVersion = p.formatVersion.toUpperCase() || getCurrentEdifactFormatVersion();
    const format = p.format.toUpperCase();
    this.formatVersion.set(formatVersion);
    this.format.set(format);
    this.version.set(p.version);
    this.requestedNode = p.node;
    this.formatVersionControl.setValue(formatVersion, { emitEvent: false });

    if (this.loadedListFormatVersion !== formatVersion) {
      this.loadedListFormatVersion = formatVersion;
      this.migs.set([]);
      this.listError.set('');
      this.migService
        .getMigs({ 'format-version': formatVersion })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: migs => {
            // Ignore a late answer for a format version the user has already left.
            if (this.loadedListFormatVersion !== formatVersion) return;
            this.migs.set(migs);
            if (!this.format() && migs.length > 0) {
              this.navigate(formatVersion, migs[0].format, migs[0].versionsnummer, '', true);
            }
          },
          error: () => {
            if (this.loadedListFormatVersion !== formatVersion) return;
            this.loadedListFormatVersion = ''; // fetch it again on the next route
            this.listError.set('Die MIGs konnten nicht geladen werden.');
          },
        });
    }

    if (!format) {
      // Also drops a tree still on its way: its answer is stale now.
      this.loadedTree = null;
      this.treeRequest = '';
      this.tree.set(null);
      this.loading.set(false);
      this.treeError.set('');
      return;
    }
    const treeKey = `${formatVersion}|${format}|${p.version}`;
    if (this.isLoaded(formatVersion, format, p.version)) {
      this.version.set(this.loadedTree!.version);
      // A click in the tree has selected the node already and needs no scrolling; back/forward
      // or a link to another node of this MIG does.
      const node = p.node ? nodeAtPath(this.tree()?.nodes ?? [], p.node) : undefined;
      this.selectByPath(p.node, node !== this.state.selected());
      return;
    }
    if (this.loading() && treeKey === this.treeRequest) return; // same MIG on its way
    this.treeRequest = treeKey;
    this.loadedTree = null;
    this.loading.set(true);
    this.treeError.set('');
    this.tree.set(null);
    this.state.roots.set([]);
    this.state.setExpanded([]);
    this.state.selected.set(null);
    this.state.focused.set(null);
    this.migService
      .getMigTree({
        'format-version': formatVersion,
        format,
        ...(p.version ? { version: p.version } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: tree => {
          // Ignore a late answer for a MIG the user has already switched away from.
          if (this.treeRequest !== treeKey) return;
          // Keyed as navigate() writes the URL: the upper-cased format and the loaded version.
          this.loadedTree = { formatVersion, format, version: tree.meta.versionsnummer };
          this.tree.set(tree);
          this.state.roots.set(tree.nodes);
          this.loading.set(false);
          this.version.set(tree.meta.versionsnummer);
          this.title.setTitle(
            `MIG ${tree.meta.format} ${tree.meta.versionsnummer} | ${formatVersion}`
          );
          // Top level open: the message's outline is visible at once.
          this.state.setExpanded(tree.nodes.filter(n => n.type === 'segment_group'));
          this.selectByPath(this.requestedNode);
        },
        error: err => {
          if (this.treeRequest !== treeKey) return;
          this.treeRequest = '';
          this.loading.set(false);
          this.treeError.set(err?.error?.message ?? 'Die MIG konnte nicht geladen werden.');
        },
      });
  }

  /** Select the node of a deep link, open its ancestors and (by default) scroll it into view. */
  private selectByPath(path: string, scroll = true): void {
    const nodes = this.tree()?.nodes ?? [];
    const node = path ? nodeAtPath(nodes, path) : undefined;
    if (!node) return;
    this.state.expand(this.index().get(node)?.ancestors ?? []);
    this.state.selected.set(node);
    this.state.focused.set(node);
    if (!scroll) return;
    setTimeout(() =>
      document
        .getElementById('mig-selected-node')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    );
  }

  onMigChange(value: string): void {
    const [format, version] = value.split('|');
    this.navigate(this.formatVersion(), format, version, '');
  }

  /** A click in the tree or the sample message: select, open, and put it into the URL. */
  pick(node: MigNode): void {
    this.state.selected.set(node);
    this.state.focused.set(node);
    if (node.children.length > 0 && !this.state.expanded().has(node)) {
      this.state.toggle(node);
    }
    const path = this.index().get(node)?.path ?? '';
    this.navigate(this.formatVersion(), this.format(), this.version(), path, true);
  }

  pickFromSample(node: MigNode): void {
    this.tab.set('tree');
    this.pick(node);
    this.selectByPath(this.index().get(node)?.path ?? '');
  }

  expandAll(): void {
    this.state.setExpanded(expandableNodes(this.tree()?.nodes ?? []));
  }

  collapseAll(): void {
    this.state.setExpanded([]);
  }

  copyLink(): void {
    navigator.clipboard?.writeText(window.location.href).then(() => {
      this.linkCopied.set(true);
      setTimeout(() => this.linkCopied.set(false), 1500);
    });
  }

  private navigate(
    formatVersion: string,
    format: string,
    version: string,
    node: string,
    replaceUrl = false
  ): void {
    const queryParams: Record<string, string> = {};
    if (version) queryParams['version'] = version;
    if (node) queryParams['node'] = node;
    this.router.navigate(format ? ['/mig', formatVersion, format] : ['/mig', formatVersion], {
      queryParams,
      replaceUrl,
    });
  }
}
