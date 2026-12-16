import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CopyButtonComponent } from './copy-button.component';

describe('CopyButtonComponent', () => {
  let fixture: ComponentFixture<CopyButtonComponent>;
  let el: HTMLElement;
  let writeText: jest.Mock;

  beforeEach(async () => {
    writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await TestBed.configureTestingModule({ imports: [CopyButtonComponent] }).compileComponents();
    fixture = TestBed.createComponent(CopyButtonComponent);
    fixture.componentRef.setInput('text', 'https://example.org/mcp');
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  const button = () => el.querySelector('button') as HTMLButtonElement;

  it('is an icon-only button labelled Kopieren', () => {
    expect(button().type).toBe('button');
    expect(button().getAttribute('aria-label')).toBe('Kopieren');
    expect(button().textContent?.trim()).toBe('');
    expect(el.querySelector('rect')).not.toBeNull();
  });

  it('copies the text, shows the check for 2 s and adds no text', async () => {
    jest.useFakeTimers();
    button().click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith('https://example.org/mcp');
    expect(button().getAttribute('aria-label')).toBe('Kopiert');
    expect(el.querySelector('rect')).toBeNull();
    expect(el.querySelector('path[d="M5 13l4 4L19 7"]')).not.toBeNull();
    expect(button().textContent?.trim()).toBe('');

    jest.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(button().getAttribute('aria-label')).toBe('Kopieren');
    expect(el.querySelector('rect')).not.toBeNull();
    jest.useRealTimers();
  });

  it('ignores a failing clipboard call', async () => {
    writeText.mockImplementation(async () => {
      throw new Error('denied');
    });
    button().click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(button().getAttribute('aria-label')).toBe('Kopieren');
  });
});
