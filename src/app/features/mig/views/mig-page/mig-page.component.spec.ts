import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MockComponent } from 'ng-mocks';

import { MigNode, MigService, MigSummary, MigTree } from '../../../../core/api';
import { HeaderComponent } from '../../../../shared/components/header/header.component';
import { FormatVersionSelectComponent } from '../../../ahbs/components/format-version-select/format-version-select.component';
import { MIG_ROUTES } from '../../mig.routes';
import { MigPageComponent } from './mig-page.component';

const leaf = (key: string): MigNode => ({
  type: 'segment',
  key,
  name: key,
  statusStd: 'M',
  statusSpecification: 'M',
  children: [],
});

const group = (key: string, children: MigNode[]): MigNode => ({
  ...leaf(key),
  type: 'segment_group',
  children,
});

const summary = (format: string, versionsnummer: string): MigSummary => ({
  format,
  versionsnummer,
  gueltigVon: null,
  gueltigBis: null,
});

const migList: MigSummary[] = [summary('MSCONS', '2.4c'), summary('UTILMD', 'S2.1')];

const treeOf = (format: string, versionsnummer: string): MigTree => ({
  meta: { ...summary(format, versionsnummer), formatVersion: 'FV2610' },
  nodes: [leaf('UNH'), group('SG1', [leaf('RFF'), leaf('DTM')]), group('SG2', [leaf('NAD')])],
});

describe('MigPageComponent', () => {
  let migService: { getMigs: jest.Mock; getMigTree: jest.Mock };
  let harness: RouterTestingHarness;
  let router: Router;

  beforeAll(() => {
    // jsdom has no scrollIntoView; selecting a deep-link node scrolls it into view.
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(async () => {
    migService = {
      getMigs: jest.fn((): Observable<MigSummary[]> => of(migList)),
      getMigTree: jest.fn((p: { format: string; version?: string }): Observable<MigTree> =>
        of(treeOf(p.format, p.version ?? (p.format === 'MSCONS' ? '2.4c' : 'S2.1')))
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'mig', children: MIG_ROUTES }]),
        { provide: MigService, useValue: migService },
      ],
    });
    TestBed.overrideComponent(MigPageComponent, {
      remove: { imports: [HeaderComponent, FormatVersionSelectComponent] },
      add: {
        imports: [MockComponent(HeaderComponent), MockComponent(FormatVersionSelectComponent)],
      },
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
  });

  const open = async (url: string): Promise<MigPageComponent> => {
    const page = await harness.navigateByUrl(url, MigPageComponent);
    await harness.fixture.whenStable();
    return page;
  };

  const settle = async (): Promise<void> => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  it('picks the first MIG of a format version in the same page instance, loading the list once', async () => {
    const page = await open('/mig/FV2610');

    expect(router.url).toBe('/mig/FV2610/MSCONS?version=2.4c');
    expect(harness.routeDebugElement?.componentInstance).toBe(page);
    expect(migService.getMigs).toHaveBeenCalledTimes(1);
    expect(migService.getMigs).toHaveBeenCalledWith({ 'format-version': 'FV2610' });
    expect(migService.getMigTree).toHaveBeenCalledTimes(1);
    expect(migService.getMigTree).toHaveBeenCalledWith({
      'format-version': 'FV2610',
      format: 'MSCONS',
      version: '2.4c',
    });
    expect(page.tree()?.meta.format).toBe('MSCONS');
  });

  it('does not pick a MIG when the URL names one', async () => {
    const page = await open('/mig/FV2610/UTILMD');

    expect(router.url).toBe('/mig/FV2610/UTILMD');
    expect(page.tree()?.meta.format).toBe('UTILMD');
    expect(page.selectedMigKey()).toBe('UTILMD|S2.1');
  });

  it('selects and opens the node of a deep link', async () => {
    const page = await open('/mig/FV2610/MSCONS?node=1-1');

    const sg1 = page.tree()!.nodes[1];
    expect(page.state.selected()).toBe(sg1.children[1]);
    expect(page.state.expanded().has(sg1)).toBe(true);
  });

  it('keeps the tree of a deep link without version when a click adds the version', async () => {
    const page = await open('/mig/FV2610/MSCONS?node=1-0');
    const tree = page.tree();
    const sg2 = tree!.nodes[2];
    page.state.expand([sg2]);

    page.pick(sg2.children[0]);
    await settle();

    expect(router.url).toBe('/mig/FV2610/MSCONS?version=2.4c&node=2-0');
    expect(migService.getMigTree).toHaveBeenCalledTimes(1);
    expect(page.tree()).toBe(tree);
    expect(page.state.expanded().has(sg2)).toBe(true);
    expect(page.state.selected()).toBe(sg2.children[0]);
  });

  it('keeps the tree of a lower-case deep link when a click normalises the URL', async () => {
    const page = await open('/mig/fv2610/mscons');
    const tree = page.tree();

    expect(migService.getMigTree).toHaveBeenCalledWith({
      'format-version': 'FV2610',
      format: 'MSCONS',
    });

    page.pick(tree!.nodes[0]);
    await settle();

    expect(router.url).toBe('/mig/FV2610/MSCONS?version=2.4c&node=0');
    expect(migService.getMigTree).toHaveBeenCalledTimes(1);
    expect(page.tree()).toBe(tree);
    expect(page.state.selected()).toBe(tree!.nodes[0]);
  });

  it('loads another version of the same format', async () => {
    const page = await open('/mig/FV2610/MSCONS');

    await router.navigateByUrl('/mig/FV2610/MSCONS?version=2.4b');
    await settle();

    expect(migService.getMigTree).toHaveBeenCalledTimes(2);
    expect(page.tree()?.meta.versionsnummer).toBe('2.4b');
  });

  it('drops a tree that answers after the user switched to another MIG', async () => {
    const answers = new Map<string, Subject<MigTree>>();
    migService.getMigTree.mockImplementation((p: { format: string }) => {
      const answer = new Subject<MigTree>();
      answers.set(p.format, answer);
      return answer;
    });
    const page = await open('/mig/FV2610/MSCONS');
    await router.navigateByUrl('/mig/FV2610/UTILMD');
    await settle();

    answers.get('UTILMD')!.next(treeOf('UTILMD', 'S2.1'));
    answers.get('MSCONS')!.next(treeOf('MSCONS', '2.4c'));

    expect(page.tree()?.meta.format).toBe('UTILMD');
    expect(page.loading()).toBe(false);
  });

  it('drops a MIG list that answers after the user switched to another format version', async () => {
    const answers = new Map<string, Subject<MigSummary[]>>();
    migService.getMigs.mockImplementation((p: { 'format-version': string }) => {
      const answer = new Subject<MigSummary[]>();
      answers.set(p['format-version'], answer);
      return answer;
    });
    const page = await open('/mig/FV2604/MSCONS');
    await router.navigateByUrl('/mig/FV2610/MSCONS');
    await settle();

    const fv2610 = [summary('MSCONS', '2.4c')];
    answers.get('FV2610')!.next(fv2610);
    answers.get('FV2604')!.next([summary('MSCONS', '2.4b')]);

    expect(page.migs()).toBe(fv2610);
    expect(migService.getMigs).toHaveBeenCalledTimes(2);
  });

  it('moves the focus through the tree with the keyboard and selects with Enter', async () => {
    const page = await open('/mig/FV2610/MSCONS');
    harness.detectChanges();
    const items = () =>
      Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('[role="treeitem"]'));
    const press = async (key: string) => {
      const target = document.activeElement as HTMLElement;
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settle();
    };

    // One tab stop: the first item.
    expect(items().map(i => i.getAttribute('tabindex'))).toEqual(
      items().map((_, n) => (n === 0 ? '0' : '-1'))
    );
    items()[0].focus();
    await press('ArrowDown');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('SG1');
    expect(document.activeElement?.getAttribute('tabindex')).toBe('0');
    // SG1 is open at load: Right goes to its first child.
    await press('ArrowRight');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('RFF');
    await press('ArrowLeft');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('SG1');
    await press('End'); // the last visible item: SG2 is open
    expect(document.activeElement?.getAttribute('aria-label')).toContain('NAD');
    await press('Home');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('UNH');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('SG2');

    await press('Enter');
    const sg2 = page.tree()!.nodes[2];
    expect(page.state.selected()).toBe(sg2);
    expect(router.url).toBe('/mig/FV2610/MSCONS?version=2.4c&node=2');
  });

  const text = (): string => harness.routeNativeElement!.textContent ?? '';
  const nextTask = () => new Promise(resolve => setTimeout(resolve));

  it('shows the MIG of a versioned deep link in the select when the list arrives later', async () => {
    const list = new Subject<MigSummary[]>();
    migService.getMigs.mockReturnValue(list);
    await open('/mig/FV2610/UTILMD?version=S2.1');

    list.next(migList); // the options arrive after the select's MIG is known
    await settle();

    const select = harness.routeNativeElement!.querySelector('select') as HTMLSelectElement;
    expect(select.options).toHaveLength(2);
    expect(select.value).toBe('UTILMD|S2.1');
    expect(select.options[1].selected).toBe(true);
  });

  it('stops loading when the user switches to a format version without MIGs mid-load', async () => {
    migService.getMigTree.mockReturnValue(new Subject<MigTree>()); // never answers
    migService.getMigs.mockImplementation((p: { 'format-version': string }) =>
      of(p['format-version'] === 'FV2610' ? migList : [])
    );
    const page = await open('/mig/FV2610/MSCONS');
    expect(page.loading()).toBe(true);

    await router.navigateByUrl('/mig/FV2604');
    await settle();

    expect(page.loading()).toBe(false);
    expect(page.error()).toBe('');
    expect(text()).not.toContain('Lade MIG');
    expect(text()).toContain('Für FV2604 sind keine MIGs in der Datenbank.');
  });

  it('fetches a MIG list again after an error, and ignores the error of a list left', async () => {
    migService.getMigs.mockReturnValueOnce(throwError(() => new Error('500')));
    const page = await open('/mig/FV2604/MSCONS');
    expect(page.error()).toBe('Die MIGs konnten nicht geladen werden.');

    await router.navigateByUrl('/mig/FV2604/UTILMD');
    await settle();
    expect(migService.getMigs).toHaveBeenCalledTimes(2);
    expect(page.migs()).toBe(migList);

    const late = new Subject<MigSummary[]>();
    migService.getMigs.mockReturnValueOnce(late);
    await router.navigateByUrl('/mig/FV2510/UTILMD');
    await router.navigateByUrl('/mig/FV2610/UTILMD');
    await settle();
    late.error(new Error('500'));
    expect(page.error()).toBe('');
  });

  it('scrolls to the node of a deep link, but not to a node clicked in the tree', async () => {
    const scroll = Element.prototype.scrollIntoView as jest.Mock;
    scroll.mockClear();
    const page = await open('/mig/FV2610/MSCONS?node=1-1');
    await nextTask();
    expect(scroll).toHaveBeenCalledTimes(1);
    scroll.mockClear();

    page.pick(page.tree()!.nodes[2]);
    await settle();
    await nextTask();

    expect(router.url).toBe('/mig/FV2610/MSCONS?version=2.4c&node=2');
    expect(scroll).not.toHaveBeenCalled();
  });
});
