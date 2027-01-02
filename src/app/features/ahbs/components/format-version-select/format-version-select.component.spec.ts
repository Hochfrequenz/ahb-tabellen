import { of, Subject } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { FormatVersionsService } from '../../../../core/api';
import { FormatVersionSelectComponent } from './format-version-select.component';
import { MockBuilder, MockRender, MockService } from 'ng-mocks';

describe('FormatVersionSelectComponent', () => {
  const mockFormatVersions = ['FV2410', 'FV2504'];

  beforeEach(() =>
    MockBuilder(FormatVersionSelectComponent).mock(
      FormatVersionsService,
      MockService(FormatVersionsService, {
        getFormatVersions: () => of(mockFormatVersions),
      })
    )
  );

  it('should render', () => {
    MockRender(FormatVersionSelectComponent);
  });

  it('does not report a value set by the form or emit when the options arrive', () => {
    const versions = new Subject<string[]>();
    TestBed.overrideProvider(FormatVersionsService, {
      useValue: { getFormatVersions: () => versions },
    });
    const fixture = MockRender(FormatVersionSelectComponent);
    const component = fixture.point.componentInstance;
    const onChange = jest.fn();
    component.registerOnChange(onChange);

    component.writeValue('FV2410');
    expect(onChange).not.toHaveBeenCalled();

    versions.next(mockFormatVersions);
    versions.complete();
    fixture.detectChanges();

    expect(component.control.value).toBe('FV2410');
    expect(component.control.enabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('should set default format version (FV2410) when no value is provided', async () => {
    // Mock current date to be before June 6, 2025
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-11-01'));

    const fixture = MockRender(FormatVersionSelectComponent);
    const component = fixture.point.componentInstance;

    // Advance timers and wait for async operations
    jest.runAllTimers();
    await fixture.whenStable();

    expect(component.control.value).toBe('FV2410');

    jest.useRealTimers();
  });

  it('should respect provided format version and not override with default', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-01-01'));

    const fixture = MockRender(FormatVersionSelectComponent);
    const component = fixture.point.componentInstance;

    component.writeValue('FV2504');

    // Advance timers and wait for async operations
    jest.runAllTimers();
    await fixture.whenStable();

    expect(component.control.value).toBe('FV2504');

    jest.useRealTimers();
  });

  it('should notify of changes through onChange callback', async () => {
    jest.useFakeTimers();

    const fixture = MockRender(FormatVersionSelectComponent);
    const component = fixture.point.componentInstance;

    // Wait for initialization
    jest.runAllTimers();
    await fixture.whenStable();

    const onChangeSpy = jest.fn();
    component.registerOnChange(onChangeSpy);

    // Simulate user selecting a different format version
    component.control.setValue('FV2504');

    // We need to run detectChanges to trigger Angular's change detection
    fixture.detectChanges();
    jest.runAllTimers();
    await fixture.whenStable();

    expect(onChangeSpy).toHaveBeenCalledWith('FV2504');

    jest.useRealTimers();
  });

  describe('Default Format Version Selection', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    async function renderAndStabilize() {
      const fixture = MockRender(FormatVersionSelectComponent);
      const component = fixture.point.componentInstance;
      jest.runAllTimers();
      await fixture.whenStable();
      return { fixture, component };
    }

    it('should return FV2404 before September 30, 2024 22:00:00 UTC', async () => {
      jest.setSystemTime(new Date('2024-09-30T21:59:59Z'));
      const { component } = await renderAndStabilize();
      expect(component.control.value).toBe('FV2404');
    });

    it('should return FV2410 between September 30, 2024 22:00:00 UTC and June 5, 2025 22:00:00 UTC', async () => {
      jest.setSystemTime(new Date('2024-09-30T22:00:01Z'));
      const { component } = await renderAndStabilize();
      expect(component.control.value).toBe('FV2410');

      // Test the upper boundary
      jest.setSystemTime(new Date('2025-06-05T21:59:59Z'));
      const { component: component2 } = await renderAndStabilize();
      expect(component2.control.value).toBe('FV2410');
    });

    it('should return FV2504 between June 5, 2025 22:00:00 UTC and September 30, 2025 22:00:00 UTC', async () => {
      jest.setSystemTime(new Date('2025-06-05T22:00:01Z'));
      const { component } = await renderAndStabilize();
      expect(component.control.value).toBe('FV2504');

      // Test the upper boundary
      jest.setSystemTime(new Date('2025-09-30T21:59:59Z'));
      const { component: component2 } = await renderAndStabilize();
      expect(component2.control.value).toBe('FV2504');
    });

    it('should return FV2510 after September 30, 2025 22:00:00 UTC', async () => {
      jest.setSystemTime(new Date('2025-09-30T22:00:01Z'));
      const { component } = await renderAndStabilize();
      expect(component.control.value).toBe('FV2510');

      // Test a far future date
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const { component: component2 } = await renderAndStabilize();
      expect(component2.control.value).toBe('FV2510');
    });
  });

  it('gives every instance its own id and ties the label to its own select', () => {
    const render = () => {
      const fixture = MockRender(FormatVersionSelectComponent);
      const element: HTMLElement = fixture.nativeElement;
      return {
        select: element.querySelector('select') as HTMLSelectElement,
        label: element.querySelector('label') as HTMLLabelElement,
      };
    };
    const first = render();
    const second = render();

    for (const { select, label } of [first, second]) {
      expect(select.id).toBeTruthy();
      expect(label.htmlFor).toBe(select.id);
    }
    expect(first.select.id).not.toBe(second.select.id);
  });
});
