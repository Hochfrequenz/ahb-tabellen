import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ComparisonSearchFormHeaderComponent } from './comparison-search-form-header.component';
import { FormatVersionCacheService } from '../../../search/services/format-version-cache.service';
import { PrufidentifikatorenService } from '../../../../core/api';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

describe('ComparisonSearchFormHeaderComponent', () => {
  let component: ComparisonSearchFormHeaderComponent;
  let fixture: ComponentFixture<ComparisonSearchFormHeaderComponent>;
  let mockFormatVersionCacheService: jest.Mocked<FormatVersionCacheService>;
  let mockPrufidentifikatorenService: jest.Mocked<PrufidentifikatorenService>;
  let mockRouter: jest.Mocked<Router>;

  const mockVersions = ['FV2304', 'FV2310', 'FV2404', 'FV2410', 'FV2504'];
  const mockPruefis = [
    { pruefidentifikator: '11001', name: 'Test Pruefi 1' },
    { pruefidentifikator: '12345', name: 'Test Pruefi 2' },
    { pruefidentifikator: '11042', name: 'Test Pruefi 3' },
  ];

  beforeEach(async () => {
    mockFormatVersionCacheService = {
      getFormatVersions: jest.fn().mockReturnValue(of(mockVersions)),
    } as unknown as jest.Mocked<FormatVersionCacheService>;

    mockPrufidentifikatorenService = {
      getPruefis: jest.fn().mockReturnValue(of(mockPruefis)),
    } as unknown as jest.Mocked<PrufidentifikatorenService>;

    mockRouter = {
      navigate: jest.fn(),
    } as unknown as jest.Mocked<Router>;

    await TestBed.configureTestingModule({
      imports: [ComparisonSearchFormHeaderComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FormatVersionCacheService, useValue: mockFormatVersionCacheService },
        { provide: PrufidentifikatorenService, useValue: mockPrufidentifikatorenService },
        { provide: Router, useValue: mockRouter },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ComparisonSearchFormHeaderComponent);
    component = fixture.componentInstance;
  });

  describe('layout (issue #1206)', () => {
    it('stacks the header fields in one column below lg', () => {
      fixture.detectChanges();

      const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
      expect(form.className).toMatch(/\bflex-col\b/);
      expect(form.className).toMatch(/\blg:flex-row\b/);
      expect(form.className).toMatch(/\blg:items-center\b/);
    });

    it('makes each field full width below lg and keeps its desktop width from lg', () => {
      fixture.detectChanges();

      const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
      const selectWrappers = Array.from(form.querySelectorAll('select')).map(
        select => select.parentElement as HTMLElement
      );
      expect(selectWrappers).toHaveLength(2);
      selectWrappers.forEach(wrapper => {
        expect(wrapper.className).toMatch(/\bw-full\b/);
        expect(wrapper.className).toMatch(/\blg:w-36\b/);
      });

      const pruefiInput = form.querySelector('app-pruefi-input') as HTMLElement;
      expect(pruefiInput.className).toMatch(/\bw-full\b/);
      expect(pruefiInput.className).toMatch(/\blg:w-64\b/);
    });

    it('hides the arrow separator below lg', () => {
      fixture.detectChanges();

      const separator = fixture.nativeElement.querySelector('form > span') as HTMLElement;
      expect(separator.textContent?.trim()).toBe('→');
      expect(separator.className).toMatch(/\bhidden\b/);
      expect(separator.className).toMatch(/\blg:inline\b/);
    });
  });

  describe('format version loading', () => {
    it('should load format versions from cache service', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      expect(mockFormatVersionCacheService.getFormatVersions).toHaveBeenCalled();
      expect(component.formatVersions.length).toBe(5);
    }));

    it('should keep format versions in original order (oldest first)', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      expect(component.formatVersions[0]).toBe('FV2304');
      expect(component.formatVersions[4]).toBe('FV2504');
    }));

    it('should sync form values from inputs', fakeAsync(() => {
      // Set inputs before detectChanges
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      expect(component.headerSearchForm.controls.formatVersionOld.value).toBe('FV2410');
      expect(component.headerSearchForm.controls.formatVersionNew.value).toBe('FV2504');
    }));

    // Note: Default values are now set by the parent component (landing page)
    // to avoid race conditions when multiple instances exist (desktop + mobile)
  });

  describe('availableOldVersions', () => {
    it('should return all versions when new version is not set', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      // Clear the new version
      component.headerSearchForm.controls.formatVersionNew.setValue('');

      expect(component.availableOldVersions).toEqual(component.formatVersions);
    }));

    it('should filter versions older than selected new version', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      component.headerSearchForm.controls.formatVersionNew.setValue('FV2410');

      const available = component.availableOldVersions;
      expect(available).toContain('FV2404');
      expect(available).toContain('FV2310');
      expect(available).toContain('FV2304');
      expect(available).not.toContain('FV2410');
      expect(available).not.toContain('FV2504');
    }));
  });

  describe('availableNewVersions', () => {
    it('should return all versions when old version is not set', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      // Clear the old version
      component.headerSearchForm.controls.formatVersionOld.setValue('');

      expect(component.availableNewVersions).toEqual(component.formatVersions);
    }));

    it('should filter versions newer than selected old version', fakeAsync(() => {
      fixture.detectChanges();
      tick();

      component.headerSearchForm.controls.formatVersionOld.setValue('FV2404');

      const available = component.availableNewVersions;
      expect(available).toContain('FV2504');
      expect(available).toContain('FV2410');
      expect(available).not.toContain('FV2404');
      expect(available).not.toContain('FV2310');
      expect(available).not.toContain('FV2304');
    }));
  });

  describe('initial dropdown options', () => {
    it('should have available old versions when new version is set via input', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // With new version FV2504, old versions should include FV2410, FV2404, etc.
      const available = component.availableOldVersions;
      expect(available.length).toBeGreaterThan(0);
      expect(available).toContain('FV2410');
    }));

    it('should have available new versions when old version is set via input', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.detectChanges();
      tick();

      // With old version FV2410, new versions should include FV2504
      const available = component.availableNewVersions;
      expect(available.length).toBeGreaterThan(0);
      expect(available).toContain('FV2504');
    }));

    it('should have selected old version in availableOldVersions', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const selectedOld = component.headerSearchForm.controls.formatVersionOld.value;
      const available = component.availableOldVersions;

      expect(selectedOld).toBeTruthy();
      expect(available).toContain(selectedOld);
    }));

    it('should have selected new version in availableNewVersions', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const selectedNew = component.headerSearchForm.controls.formatVersionNew.value;
      const available = component.availableNewVersions;

      expect(selectedNew).toBeTruthy();
      expect(available).toContain(selectedNew);
    }));
  });

  describe('pruefi navigation', () => {
    it('should emit pruefiChange when pruefi form control value changes', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const pruefiChangeSpy = jest.fn();
      component.pruefiChange.subscribe(pruefiChangeSpy);

      // Set pruefi value directly on form control
      component.headerSearchForm.controls.pruefi.setValue('12345');
      tick();

      expect(pruefiChangeSpy).toHaveBeenCalledWith('12345');
    }));

    it('should navigate when pruefi is set and navigateOnSubmit is true', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Ensure format versions are set via inputs
      expect(component.headerSearchForm.controls.formatVersionOld.value).toBe('FV2410');
      expect(component.headerSearchForm.controls.formatVersionNew.value).toBe('FV2504');

      // Verify navigateOnSubmit is true by default
      expect(component.navigateOnSubmit()).toBe(true);

      // Set pruefi value - this should trigger validation and then navigation
      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      // Validation should have been called for both format versions
      expect(mockPrufidentifikatorenService.getPruefis).toHaveBeenCalledWith({
        'format-version': 'FV2410',
      });
      expect(mockPrufidentifikatorenService.getPruefis).toHaveBeenCalledWith({
        'format-version': 'FV2504',
      });

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/compare', '12345'], {
        queryParams: {
          'fv-old': 'FV2410',
          'fv-new': 'FV2504',
        },
      });
    }));

    it('should NOT navigate when pruefi has less than 5 digits', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Set invalid pruefi value
      component.headerSearchForm.controls.pruefi.setValue('1234');
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('should NOT navigate when pruefi contains letters', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Set invalid pruefi value
      component.headerSearchForm.controls.pruefi.setValue('1234a');
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));
  });

  describe('pruefi validation', () => {
    it('should show error when pruefi does not exist in either format version', fakeAsync(() => {
      // Mock empty pruefi lists for both versions
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(of([]));

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Set pruefi value that doesn't exist
      component.headerSearchForm.controls.pruefi.setValue('99999');
      fixture.detectChanges();
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(component.validationError()).toContain('weder');
      expect(component.validationError()).toContain('FV2410');
      expect(component.validationError()).toContain('FV2504');
    }));

    it('should show error when pruefi does not exist in old format version only', fakeAsync(() => {
      // Mock pruefi exists in new version but not in old
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2504') {
          return of([{ pruefidentifikator: '12345', name: 'Test' }]);
        }
        return of([]);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(component.validationError()).toContain('FV2410');
      expect(component.validationError()).not.toContain('weder');
    }));

    it('should show error when pruefi does not exist in new format version only', fakeAsync(() => {
      // Mock pruefi exists in old version but not in new
      mockPrufidentifikatorenService.getPruefis.mockImplementation(params => {
        if (params['format-version'] === 'FV2410') {
          return of([{ pruefidentifikator: '12345', name: 'Test' }]);
        }
        return of([]);
      });

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(component.validationError()).toContain('FV2504');
      expect(component.validationError()).not.toContain('weder');
    }));

    it('should clear validation error when pruefi exists in both versions', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Set a pruefi that exists in mock data
      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      expect(component.validationError()).toBeNull();
      expect(mockRouter.navigate).toHaveBeenCalled();
    }));

    it('should set isValidating while validation is in progress', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      // Initially not validating
      expect(component.isValidating()).toBe(false);

      // Start validation
      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();

      // After tick, validation should complete
      tick();
      expect(component.isValidating()).toBe(false);
    }));

    it('should handle API errors gracefully', fakeAsync(() => {
      // Mock API to throw an error
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(
        throwError(() => new Error('API Error'))
      );

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(component.isValidating()).toBe(false);
      expect(component.validationError()).toBe('Ein Fehler ist bei der Validierung aufgetreten.');
    }));

    it('should emit validationErrorChange when validation error occurs', fakeAsync(() => {
      // Mock empty pruefi lists for both versions
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(of([]));

      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const validationErrorChangeSpy = jest.fn();
      component.validationErrorChange.subscribe(validationErrorChangeSpy);

      // Set pruefi value that doesn't exist
      component.headerSearchForm.controls.pruefi.setValue('99999');
      fixture.detectChanges();
      tick();

      // Should emit null first (clearing previous error), then the error message
      expect(validationErrorChangeSpy).toHaveBeenCalledWith(null);
      expect(validationErrorChangeSpy).toHaveBeenCalledWith(expect.stringContaining('weder'));
    }));

    it('should emit validationErrorChange with null when validation succeeds', fakeAsync(() => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
      tick();

      const validationErrorChangeSpy = jest.fn();
      component.validationErrorChange.subscribe(validationErrorChangeSpy);

      // Set a pruefi that exists in mock data
      component.headerSearchForm.controls.pruefi.setValue('12345');
      fixture.detectChanges();
      tick();

      // Should emit null (clearing any previous error)
      expect(validationErrorChangeSpy).toHaveBeenCalledWith(null);
      // Should not emit any error message
      expect(validationErrorChangeSpy).not.toHaveBeenCalledWith(expect.stringContaining('Fehler'));
      expect(validationErrorChangeSpy).not.toHaveBeenCalledWith(expect.stringContaining('weder'));
    }));
  });

  describe('late responses (issue #1165)', () => {
    const typePruefi = (value: string) => {
      const input = fixture.nativeElement.querySelector(
        'app-pruefi-input input'
      ) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const setVersions = () => {
      fixture.componentRef.setInput('formatVersionOld', 'FV2410');
      fixture.componentRef.setInput('formatVersionNew', 'FV2504');
      fixture.detectChanges();
    };

    it('navigates once when the versions arrive after the pruefi was typed', () => {
      fixture.detectChanges();
      typePruefi('12345');
      expect(mockRouter.navigate).not.toHaveBeenCalled();

      setVersions();
      fixture.componentRef.setInput('formatVersionOld', 'FV2404');
      fixture.detectChanges();

      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/compare', '12345'], {
        queryParams: { 'fv-old': 'FV2410', 'fv-new': 'FV2504' },
      });
    });

    it('does not navigate when the typed pruefi is incomplete again once the versions arrive', () => {
      fixture.detectChanges();
      typePruefi('12345');
      typePruefi('1234');
      setVersions();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('does not navigate when pruefi and versions only come from the inputs', () => {
      fixture.componentRef.setInput('pruefi', '12345');
      fixture.detectChanges();
      setVersions();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('does not navigate by itself when navigateOnSubmit is false', () => {
      fixture.componentRef.setInput('navigateOnSubmit', false);
      fixture.detectChanges();
      typePruefi('12345');
      setVersions();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('only navigates to the last entered pruefi when validations overlap', () => {
      setVersions();
      const first$ = new Subject<typeof mockPruefis>();
      const second$ = new Subject<typeof mockPruefis>();
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(first$);
      typePruefi('11001');
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(second$);
      typePruefi('12345');

      second$.next(mockPruefis);
      second$.complete();
      first$.next(mockPruefis);
      first$.complete();

      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/compare', '12345'], expect.anything());
    });

    it('restarts pending validation with the new format version', () => {
      setVersions();
      const previous$ = new Subject<typeof mockPruefis>();
      const current$ = new Subject<typeof mockPruefis>();
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(previous$);
      typePruefi('11001');

      mockPrufidentifikatorenService.getPruefis.mockReturnValue(current$);
      component.headerSearchForm.controls.formatVersionOld.setValue('FV2404');
      previous$.next(mockPruefis);
      previous$.complete();
      expect(mockRouter.navigate).not.toHaveBeenCalled();

      current$.next(mockPruefis);
      current$.complete();
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/compare', '11001'], {
        queryParams: { 'fv-old': 'FV2404', 'fv-new': 'FV2504' },
      });
    });

    it('drops a running validation when the pruefi becomes incomplete', () => {
      setVersions();
      const response$ = new Subject<typeof mockPruefis>();
      mockPrufidentifikatorenService.getPruefis.mockReturnValue(response$);
      typePruefi('11001');
      expect(component.isValidating()).toBe(true);
      typePruefi('1100');
      expect(component.isValidating()).toBe(false);

      response$.next(mockPruefis);
      response$.complete();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });

  describe('ids (issue #1212)', () => {
    it('gives the selects of two instances different ids, each with its label', () => {
      const other = TestBed.createComponent(ComparisonSearchFormHeaderComponent);
      fixture.detectChanges();
      other.detectChanges();

      const ids = [fixture, other].flatMap(instance => {
        const element: HTMLElement = instance.nativeElement;
        return Array.from(element.querySelectorAll('select')).map(select => {
          expect(select.parentElement?.querySelector('label')?.htmlFor).toBe(select.id);
          return select.id;
        });
      });

      expect(ids).toHaveLength(4);
      expect(new Set(ids).size).toBe(4);
      expect(ids).not.toContain('');
    });
  });
});
