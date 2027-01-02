import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ComparisonTableComponent } from './comparison-table.component';
import { AhbDiffLine } from '../../../../core/api';
import { environment } from '../../../../environments/environment';

function makeLine(overrides: Partial<AhbDiffLine> = {}): AhbDiffLine {
  return {
    id_path: 'row-1',
    sort_path: 'sort-1',
    diff_status: 'modified',
    changed_columns: ['bedingung'],
    old: { bedingung: 'alte Bedingung' },
    new: { bedingung: 'neue Bedingung' },
    ...overrides,
  };
}

describe('ComparisonTableComponent', () => {
  let fixture: ComponentFixture<ComparisonTableComponent>;
  let component: ComparisonTableComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ComparisonTableComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ComparisonTableComponent);
    component = fixture.componentInstance;
  });

  describe('header labels', () => {
    it('shows "Alte/Neue Version" for a format-version comparison (no pruefiOld/pruefiNew)', () => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();

      expect(component.headerLabelOld).toBe('Alte Version (FV2410)');
      expect(component.headerLabelNew).toBe('Neue Version (FV2504)');
    });

    it('shows "Alte/Neue Version" when pruefiOld and pruefiNew are the same Pruefi', () => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.componentRef.setInput('pruefiOld', '55014');
      fixture.componentRef.setInput('pruefiNew', '55014');
      fixture.detectChanges();

      expect(component.headerLabelOld).toBe('Alte Version (FV2410)');
      expect(component.headerLabelNew).toBe('Neue Version (FV2504)');
    });

    it('shows "Prüfi X" without the format version for a Pruefi-vs-Pruefi comparison', () => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2604');
      fixture.componentRef.setInput('formatVersionNew', 'FV2604');
      fixture.componentRef.setInput('pruefiOld', '55002');
      fixture.componentRef.setInput('pruefiNew', '55003');
      fixture.detectChanges();

      expect(component.headerLabelOld).toBe('Prüfi 55002');
      expect(component.headerLabelNew).toBe('Prüfi 55003');
    });

    it('renders the Pruefi labels in the table header', () => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2604');
      fixture.componentRef.setInput('formatVersionNew', 'FV2604');
      fixture.componentRef.setInput('pruefiOld', '55002');
      fixture.componentRef.setInput('pruefiNew', '55003');
      fixture.detectChanges();

      const headerCells = fixture.nativeElement.querySelectorAll('thead tr:first-child th');
      expect(headerCells[0].textContent.trim()).toBe('Prüfi 55002');
      expect(headerCells[2].textContent.trim()).toBe('Prüfi 55003');
    });
  });

  describe('AHB version and publication date', () => {
    const headers = (meta: object): string[] => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2604');
      fixture.componentRef.setInput('formatVersionNew', 'FV2610');
      fixture.componentRef.setInput('meta', meta);
      fixture.detectChanges();
      const cells: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('thead tr:first-child th')
      );
      return [cells[0], cells[2]].map(c => c.textContent!.replace(/\s+/g, ' ').trim());
    };

    it('shows them next to the format version, like the AHB page does', () => {
      expect(
        headers({
          versionsnummer_old: '2.1',
          veroeffentlichungsdatum_old: '2026-06-29',
          versionsnummer_new: '1.1a und 1.0f',
          veroeffentlichungsdatum_new: '2026-11-19',
        })
      ).toEqual([
        'Alte Version (FV2604) Version: 2.1 · Publikationsdatum: 29.06.2026',
        'Neue Version (FV2610) Version: 1.1a und 1.0f · Publikationsdatum: 19.11.2026',
      ]);
    });

    it('leaves out what is missing', () => {
      expect(
        headers({ versionsnummer_old: '2.1', veroeffentlichungsdatum_new: '2026-11-19' })
      ).toEqual([
        'Alte Version (FV2604) Version: 2.1',
        'Neue Version (FV2610) Publikationsdatum: 19.11.2026',
      ]);
      expect(headers({})).toEqual(['Alte Version (FV2604)', 'Neue Version (FV2610)']);
    });
  });

  describe('layout', () => {
    it('gives the table a minimum width below lg so it scrolls instead of squeezing', () => {
      fixture.componentRef.setInput('lines', [makeLine()]);
      fixture.detectChanges();

      const table: HTMLElement = fixture.nativeElement.querySelector('table');
      expect(table.className).toContain('max-lg:min-w-[1200px]');
    });

    it('keeps right padding inside the scroll area below lg', () => {
      fixture.componentRef.setInput('lines', [makeLine()]);
      fixture.detectChanges();

      const wrapper: HTMLElement = fixture.nativeElement.querySelector('table').parentElement;
      expect(wrapper.className).toContain('max-lg:pr-4');
      expect(wrapper.className).toContain('max-lg:min-w-[calc(1200px+1rem)]');
    });
  });

  describe('EBD links', () => {
    const ebdUrl = (fv: string) => `${environment.ebdBaseUrl}/ebd/?formatversion=${fv}&ebd=E_0401`;

    it.each([
      ['FV2310', 'FV2404', [ebdUrl('FV2404')]],
      ['FV2404', 'FV2310', [ebdUrl('FV2404')]],
      ['FV2304', 'FV2310', []],
      ['FV2404', 'FV2410', [ebdUrl('FV2404'), ebdUrl('FV2410')]],
    ])('links each side only if the EBD app has its version (%s/%s)', (fvOld, fvNew, hrefs) => {
      const side = { qualifier: 'E_0401', ebd_key: 'E_0401' };
      fixture.componentRef.setInput('formatVersionOld', fvOld);
      fixture.componentRef.setInput('formatVersionNew', fvNew);
      fixture.componentRef.setInput('lines', [makeLine({ old: side, new: side })]);
      fixture.detectChanges();

      const body: HTMLElement = fixture.nativeElement.querySelector('tbody');
      const links = Array.from(body.querySelectorAll('a')).map(a => a.getAttribute('href'));
      expect(links).toEqual(hrefs);
      // Both sides keep showing the value, with or without a link.
      expect(body.textContent?.match(/E_0401/g)).toHaveLength(2);
    });
  });

  describe('conditions column', () => {
    it('always renders the conditions column and cell content for every row', () => {
      fixture.componentRef.setInput('lines', [makeLine()]);
      fixture.detectChanges();

      const subHeaders = Array.from(
        fixture.nativeElement.querySelectorAll('thead tr:nth-child(2) th')
      ) as HTMLElement[];
      const conditionHeaders = subHeaders.filter(th => th.textContent?.trim() === 'Bedingungen');
      expect(conditionHeaders.length).toBe(2);

      const text = fixture.nativeElement.textContent;
      expect(text).toContain('alte Bedingung');
      expect(text).toContain('neue Bedingung');
    });

    it('renders no chevron while nothing is truncated', () => {
      fixture.componentRef.setInput('lines', [makeLine()]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('button').length).toBe(0);
    });

    it('renders a down chevron once a side is truncated', () => {
      const line = makeLine();
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.onConditionsTruncated(line, 'old', true);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button');
      expect(button).toBeTruthy();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.querySelector('i').classList).toContain('mdi-chevron-down');
    });

    it('bounces the chevron without resizing it when the change is hidden below the clamp', () => {
      const line = makeLine({ changed_columns: ['bedingung'] });
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.onConditionsTruncated(line, 'old', true);
      component.onConditionsChangeHidden(line, 'old', true);
      fixture.detectChanges();

      const icon = fixture.nativeElement.querySelector('button i');
      expect(icon.classList).toContain('animate-bounce');
      // The chevron keeps its normal size and text colour; the bounce is the only cue.
      expect(icon.classList).toContain('text-base');
      expect(icon.classList).not.toContain('text-xl');
      expect(icon.classList).not.toContain('text-hf-dunkel-rose');
      expect(component.conditionsToggleLabel(line, 'old')).toContain('enthält eine Änderung');
    });

    it('does not bounce the chevron when the change is still visible', () => {
      const line = makeLine();
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.onConditionsTruncated(line, 'old', true);
      component.onConditionsChangeHidden(line, 'old', false);
      fixture.detectChanges();

      const icon = fixture.nativeElement.querySelector('button i');
      expect(icon).toBeTruthy();
      expect(icon.classList).toContain('text-base');
      expect(icon.classList).not.toContain('animate-bounce');
    });

    it('bounces both arrows of a row when either side has a hidden change', () => {
      const line = makeLine({ changed_columns: ['bedingung'] });
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      // Both sides truncated (so both chevrons render), but only the new side hides a change.
      component.onConditionsTruncated(line, 'old', true);
      component.onConditionsTruncated(line, 'new', true);
      component.onConditionsChangeHidden(line, 'new', true);
      fixture.detectChanges();

      const icons = fixture.nativeElement.querySelectorAll('button i');
      expect(icons.length).toBe(2);
      expect(icons[0].classList).toContain('animate-bounce');
      expect(icons[1].classList).toContain('animate-bounce');
    });

    it('expands and collapses a row on chevron click', () => {
      const line = makeLine();
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.onConditionsTruncated(line, 'old', true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('.line-clamp-1').length).toBeGreaterThan(0);

      const button = fixture.nativeElement.querySelector('button');
      button.click();
      fixture.detectChanges();

      expect(component.isExpanded(line)).toBe(true);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(button.querySelector('i').classList).toContain('mdi-chevron-up');
      expect(fixture.nativeElement.querySelectorAll('.line-clamp-1').length).toBe(0);

      button.click();
      fixture.detectChanges();
      expect(component.isExpanded(line)).toBe(false);
    });

    it('expands only collapsible rows via expandAllCollapsible and clears via collapseAll', () => {
      const collapsible = makeLine({ id_path: 'collapsible' });
      const plain = makeLine({ id_path: 'plain' });
      fixture.componentRef.setInput('lines', [collapsible, plain]);
      fixture.detectChanges();

      component.onConditionsTruncated(collapsible, 'old', true);
      fixture.detectChanges();

      component.expandAllCollapsible();
      expect(component.isExpanded(collapsible)).toBe(true);
      expect(component.isExpanded(plain)).toBe(false);

      component.collapseAll();
      expect(component.isExpanded(collapsible)).toBe(false);
    });
  });

  describe('expansion state reset', () => {
    it('keeps expansion when only lines change (e.g. filtering)', () => {
      const line = makeLine();
      fixture.componentRef.setInput('pruefi', '55014');
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.toggleRow(line);
      expect(component.isExpanded(line)).toBe(true);

      // A filter toggle produces a new `lines` array but keeps the same comparison.
      fixture.componentRef.setInput('lines', [makeLine()]);
      fixture.detectChanges();

      expect(component.isExpanded(line)).toBe(true);
    });

    it('resets expansion when the comparison identity changes', () => {
      const line = makeLine();
      fixture.componentRef.setInput('pruefi', '55014');
      fixture.componentRef.setInput('lines', [line]);
      fixture.detectChanges();

      component.toggleRow(line);
      component.onConditionsTruncated(line, 'old', true);
      expect(component.isExpanded(line)).toBe(true);

      fixture.componentRef.setInput('pruefi', '55015');
      fixture.detectChanges();

      expect(component.isExpanded(line)).toBe(false);
      expect(component.isCollapsible(line)).toBe(false);
    });
  });
});
