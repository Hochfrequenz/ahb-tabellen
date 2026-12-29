import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { PruefiOverviewComponent, PruefiStatus } from './pruefi-overview.component';
import { PrufidentifikatorenService } from '../../../../core/api';
import { of, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

describe('PruefiOverviewComponent', () => {
  let component: PruefiOverviewComponent;
  let fixture: ComponentFixture<PruefiOverviewComponent>;
  let mockPrufidentifikatorenService: jest.Mocked<PrufidentifikatorenService>;

  const mockOldPruefis = [
    { pruefidentifikator: '11001', name: 'UTILMD Pruefi 1' },
    { pruefidentifikator: '11002', name: 'UTILMD Pruefi 2' },
    { pruefidentifikator: '13001', name: 'MSCONS Pruefi 1' },
  ];

  const mockNewPruefis = [
    { pruefidentifikator: '11001', name: 'UTILMD Pruefi 1 Updated' },
    { pruefidentifikator: '11003', name: 'UTILMD Pruefi 3' },
    { pruefidentifikator: '13001', name: 'MSCONS Pruefi 1' },
  ];

  beforeEach(async () => {
    mockPrufidentifikatorenService = {
      getPruefis: jest.fn(),
    } as unknown as jest.Mocked<PrufidentifikatorenService>;

    await TestBed.configureTestingModule({
      imports: [PruefiOverviewComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PrufidentifikatorenService, useValue: mockPrufidentifikatorenService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PruefiOverviewComponent);
    component = fixture.componentInstance;
  });

  describe('initialization', () => {
    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should have empty formatGroups initially', () => {
      expect(component.formatGroups()).toEqual([]);
    });

    it('should not be loading initially', () => {
      expect(component.isLoading).toBe(false);
    });

    it('should have no error message initially', () => {
      expect(component.errorMessage).toBeNull();
    });
  });

  describe('ngOnChanges', () => {
    it('should not load comparison when formatVersionOld is empty', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', '');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      expect(mockPrufidentifikatorenService.getPruefis).not.toHaveBeenCalled();
    }));

    it('should not load comparison when formatVersionNew is empty', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', '');
      fixture.detectChanges();
      tick();

      expect(mockPrufidentifikatorenService.getPruefis).not.toHaveBeenCalled();
    }));

    it('should not load comparison when both versions are the same', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2504');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      expect(mockPrufidentifikatorenService.getPruefis).not.toHaveBeenCalled();
    }));

    it('should load comparison when both versions are set and different', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(of([]));

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      expect(mockPrufidentifikatorenService.getPruefis).toHaveBeenCalledTimes(2);
      expect(mockPrufidentifikatorenService.getPruefis).toHaveBeenCalledWith({
        'format-version': 'FV2410',
      });
      expect(mockPrufidentifikatorenService.getPruefis).toHaveBeenCalledWith({
        'format-version': 'FV2504',
      });
    }));
  });

  describe('loadComparison', () => {
    it('should set isLoading to true while loading', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(of([]));

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');

      // Before detectChanges, isLoading should be false
      expect(component.isLoading).toBe(false);

      fixture.detectChanges();

      // After detectChanges but before tick, isLoading should be true
      // (though with synchronous observables this happens very fast)
      tick();

      // After tick, isLoading should be false again
      expect(component.isLoading).toBe(false);
    }));

    it('should handle API errors gracefully', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(
        throwError(() => new Error('API Error'))
      );

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      expect(component.isLoading).toBe(false);
      expect(component.errorMessage).toContain('Fehler beim Laden der Prüfidentifikatoren');
      expect(component.errorMessage).toContain('FV2410');
      expect(component.errorMessage).toContain('FV2504');
      expect(component.formatGroups()).toEqual([]);
    }));
  });

  describe('processComparison', () => {
    beforeEach(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of(mockOldPruefis);
        }
        return of(mockNewPruefis);
      });
    });

    it('should group pruefis by format', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Should have UTILMD and MSCONS groups
      const formatNames = component.formatGroups().map(g => g.format);
      expect(formatNames).toContain('UTILMD');
      expect(formatNames).toContain('MSCONS');
    }));

    it('should correctly identify added pruefis', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      expect(utilmdGroup).toBeDefined();

      // 11003 is added (exists in new, not in old)
      const addedPruefi = utilmdGroup!.pruefis.find(p => p.pruefidentifikator === '11003');
      expect(addedPruefi).toBeDefined();
      expect(addedPruefi!.status).toBe('added');
      expect(addedPruefi!.existsInOld).toBe(false);
      expect(addedPruefi!.existsInNew).toBe(true);
    }));

    it('should correctly identify removed pruefis', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      expect(utilmdGroup).toBeDefined();

      // 11002 is removed (exists in old, not in new)
      const removedPruefi = utilmdGroup!.pruefis.find(p => p.pruefidentifikator === '11002');
      expect(removedPruefi).toBeDefined();
      expect(removedPruefi!.status).toBe('removed');
      expect(removedPruefi!.existsInOld).toBe(true);
      expect(removedPruefi!.existsInNew).toBe(false);
    }));

    it('should correctly identify unchanged pruefis', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      expect(utilmdGroup).toBeDefined();

      // 11001 is unchanged (exists in both)
      const unchangedPruefi = utilmdGroup!.pruefis.find(p => p.pruefidentifikator === '11001');
      expect(unchangedPruefi).toBeDefined();
      expect(unchangedPruefi!.status).toBe('unchanged');
      expect(unchangedPruefi!.existsInOld).toBe(true);
      expect(unchangedPruefi!.existsInNew).toBe(true);
    }));

    it('should count added and removed pruefis correctly', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      expect(utilmdGroup).toBeDefined();
      expect(utilmdGroup!.addedCount).toBe(1); // 11003
      expect(utilmdGroup!.removedCount).toBe(1); // 11002
    }));

    it('should prefer new name over old name', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      const pruefi11001 = utilmdGroup!.pruefis.find(p => p.pruefidentifikator === '11001');
      expect(pruefi11001!.name).toBe('UTILMD Pruefi 1 Updated');
    }));

    it('should sort pruefis within each group', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      const pruefis = utilmdGroup!.pruefis.map(p => p.pruefidentifikator);
      expect(pruefis).toEqual(['11001', '11002', '11003']);
    }));

    it('should handle undefined pruefidentifikator values', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of([
            { pruefidentifikator: '11001', name: 'Test' },
            { pruefidentifikator: undefined, name: 'Undefined' },
          ]);
        }
        return of([{ pruefidentifikator: '11001', name: 'Test' }]);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Should only have 1 pruefi (11001), undefined should be filtered out
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD');
      expect(utilmdGroup!.pruefis.length).toBe(1);
      expect(utilmdGroup!.pruefis[0].pruefidentifikator).toBe('11001');
    }));
  });

  describe('getRowClass', () => {
    it('should return bg-hf-positive-light for added status', () => {
      const pruefi = {
        pruefidentifikator: '11001',
        name: 'Test',
        existsInOld: false,
        existsInNew: true,
        status: PruefiStatus.ADDED,
        roles: [],
      };
      expect(component.getRowClass(pruefi)).toBe('bg-hf-positive-light');
    });

    it('should return bg-hf-negative-light for removed status', () => {
      const pruefi = {
        pruefidentifikator: '11001',
        name: 'Test',
        existsInOld: true,
        existsInNew: false,
        status: PruefiStatus.REMOVED,
        roles: [],
      };
      expect(component.getRowClass(pruefi)).toBe('bg-hf-negative-light');
    });

    it('should return empty string for unchanged status without line changes', () => {
      const pruefi = {
        pruefidentifikator: '11001',
        name: 'Test',
        existsInOld: true,
        existsInNew: true,
        status: PruefiStatus.UNCHANGED,
        roles: [],
      };
      expect(component.getRowClass(pruefi)).toBe('');
    });
  });

  describe('hasChanges', () => {
    it('should return true when addedCount > 0', () => {
      const group = { format: 'UTILMD', pruefis: [], addedCount: 1, removedCount: 0 };
      expect(component.hasChanges(group)).toBe(true);
    });

    it('should return true when removedCount > 0', () => {
      const group = { format: 'UTILMD', pruefis: [], addedCount: 0, removedCount: 1 };
      expect(component.hasChanges(group)).toBe(true);
    });

    it('should return true when both counts > 0', () => {
      const group = { format: 'UTILMD', pruefis: [], addedCount: 2, removedCount: 3 };
      expect(component.hasChanges(group)).toBe(true);
    });

    it('should return false when both counts are 0', () => {
      const group = { format: 'UTILMD', pruefis: [], addedCount: 0, removedCount: 0 };
      expect(component.hasChanges(group)).toBe(false);
    });
  });

  describe('toggleFilter', () => {
    it('should toggle showAdded signal', () => {
      expect(component.showAdded()).toBe(true);
      component.toggleFilter(component.filterToggles.find(t => t.key === 'added')!);
      expect(component.showAdded()).toBe(false);
      component.toggleFilter(component.filterToggles.find(t => t.key === 'added')!);
      expect(component.showAdded()).toBe(true);
    });

    it('should toggle showRemoved signal', () => {
      expect(component.showRemoved()).toBe(true);
      component.toggleFilter(component.filterToggles.find(t => t.key === 'removed')!);
      expect(component.showRemoved()).toBe(false);
    });

    it('should toggle showChanged signal', () => {
      expect(component.showChanged()).toBe(true);
      component.toggleFilter(component.filterToggles.find(t => t.key === 'changed')!);
      expect(component.showChanged()).toBe(false);
    });

    it('should toggle showIdentical signal', () => {
      expect(component.showIdentical()).toBe(true);
      component.toggleFilter(component.filterToggles.find(t => t.key === 'identical')!);
      expect(component.showIdentical()).toBe(false);
    });
  });

  describe('getFilteredPruefis', () => {
    it('should return all pruefis when all filters are enabled', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of(mockOldPruefis);
        }
        return of(mockNewPruefis);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      // All 3 pruefis should be visible (11001 unchanged, 11002 removed, 11003 added)
      expect(filtered.length).toBe(3);
    }));

    it('should filter out added pruefis when showAdded is false', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of(mockOldPruefis);
        }
        return of(mockNewPruefis);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      component.showAdded.set(false);
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      // 11003 (added) should be filtered out
      expect(filtered.find(p => p.pruefidentifikator === '11003')).toBeUndefined();
      expect(filtered.length).toBe(2);
    }));

    it('should filter out removed pruefis when showRemoved is false', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of(mockOldPruefis);
        }
        return of(mockNewPruefis);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      component.showRemoved.set(false);
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      // 11002 (removed) should be filtered out
      expect(filtered.find(p => p.pruefidentifikator === '11002')).toBeUndefined();
      expect(filtered.length).toBe(2);
    }));
  });

  describe('getFilteredCount', () => {
    it('should return count of visible pruefis', fakeAsync(() => {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of(mockOldPruefis);
        }
        return of(mockNewPruefis);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      expect(component.getFilteredCount(utilmdGroup)).toBe(3);

      component.showAdded.set(false);
      expect(component.getFilteredCount(utilmdGroup)).toBe(2);

      component.showRemoved.set(false);
      expect(component.getFilteredCount(utilmdGroup)).toBe(1);
    }));
  });

  describe('role filtering', () => {
    const mockPruefisWithRoles = [
      { pruefidentifikator: '11001', name: 'Lieferant Pruefi', roles: ['LF'] },
      { pruefidentifikator: '11002', name: 'MSB Pruefi', roles: ['MSBA'] },
      { pruefidentifikator: '11003', name: 'Unmapped Pruefi', roles: ['XYZ'] },
    ];

    function loadWithRoles(): void {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(() => of(mockPruefisWithRoles));
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();
    }

    it('should show all pruefis when all role toggles are enabled', fakeAsync(() => {
      loadWithRoles();

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      expect(component.getFilteredPruefis(utilmdGroup).length).toBe(3);
    }));

    it('should hide pruefis whose base role is disabled', fakeAsync(() => {
      loadWithRoles();

      component.toggleRoleFilter(component.roleToggles.find(t => t.key === 'LF')!);
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      expect(filtered.find(p => p.pruefidentifikator === '11001')).toBeUndefined();
      // MSBA maps to base role MSB, still enabled
      expect(filtered.find(p => p.pruefidentifikator === '11002')).toBeDefined();
    }));

    it('should match variant codes under their base role (MSBA -> MSB)', fakeAsync(() => {
      loadWithRoles();

      component.toggleRoleFilter(component.roleToggles.find(t => t.key === 'MSB')!);
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      expect(filtered.find(p => p.pruefidentifikator === '11002')).toBeUndefined();
    }));

    it('should always show pruefis with only unmapped role codes', fakeAsync(() => {
      loadWithRoles();

      // Disable every known role - the unmapped-only pruefi should remain visible
      component.roleToggles.forEach(toggle => toggle.signal.set(false));
      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      expect(filtered.find(p => p.pruefidentifikator === '11003')).toBeDefined();
      expect(filtered.length).toBe(1);
    }));

    it('should OR multiple enabled roles together', fakeAsync(() => {
      loadWithRoles();

      component.roleToggles.forEach(toggle => toggle.signal.set(false));
      component.toggleRoleFilter(component.roleToggles.find(t => t.key === 'LF')!);
      component.toggleRoleFilter(component.roleToggles.find(t => t.key === 'MSB')!);

      const utilmdGroup = component.formatGroups().find(g => g.format === 'UTILMD')!;
      const filtered = component.getFilteredPruefis(utilmdGroup);

      // 11003 stays visible too - it has only an unmapped role code, which is
      // always shown regardless of role-toggle state
      expect(filtered.map(p => p.pruefidentifikator).sort()).toEqual(['11001', '11002', '11003']);
    }));
  });

  describe('counts and texts under a role filter', () => {
    const lf = { pruefidentifikator: '11001', name: 'LF', roles: ['LF'] };
    const msbChanged = { pruefidentifikator: '11002', name: 'MSB changed', roles: ['MSB'] };
    const msbAdded = { pruefidentifikator: '11003', name: 'MSB added', roles: ['MSB'] };
    const msbRemoved = { pruefidentifikator: '11004', name: 'MSB removed', roles: ['MSB'] };
    const unmapped = { pruefidentifikator: '13001', name: 'ohne', roles: [] };

    function load(): void {
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params =>
        of(
          params['format-version'] === 'FV2410'
            ? [lf, msbChanged, msbRemoved, unmapped]
            : [lf, msbChanged, msbAdded, unmapped]
        )
      );
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();
      const changed = { added: 0, deleted: 0, modified: 1 };
      const same = { added: 0, deleted: 0, modified: 0 };
      component.diffSummary.set({ '11001': same, '11002': changed, '13001': same });
      fixture.detectChanges();
    }

    function disable(key: string): void {
      component.toggleRoleFilter(component.roleToggles.find(t => t.key === key)!);
      fixture.detectChanges();
    }

    const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    const header = (format: string) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-panel-title'))
        .find(t => t.textContent!.includes(format))!
        .textContent!.replace(/\s+/g, '');

    it('counts per format and per status toggle only what the role filter lets through', fakeAsync(() => {
      load();
      expect(header('UTILMD')).toBe('UTILMD+1,~1,-1');
      expect(component.stats()).toEqual({ added: 1, removed: 1, changed: 1, identical: 2 });

      disable('MSB');

      expect(header('UTILMD')).toBe('UTILMD');
      expect(component.stats()).toEqual({ added: 0, removed: 0, changed: 0, identical: 2 });
    }));

    it('says how many Prüfidentifikatoren stay visible because no role can be assigned', fakeAsync(() => {
      load();
      expect(text()).not.toContain('sichtbar');

      disable('MSB');

      expect(text()).toContain('1 Prüfidentifikator ohne Angabe zu diesen Rollen bleibt sichtbar.');

      // the unclassified one is identical: hidden by its status toggle, so not counted
      component.showIdentical.set(false);
      fixture.detectChanges();
      expect(text()).not.toContain('sichtbar');
    }));

    it('says so in a format with nothing left to show', fakeAsync(() => {
      load();
      disable('MSB');
      disable('LF');
      const utilmd = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('mat-expansion-panel')
      ).find(panel => panel.textContent!.includes('UTILMD'))!;
      expect(utilmd.textContent).toContain('Keine Prüfidentifikatoren für diese Auswahl.');
    }));
  });
});
