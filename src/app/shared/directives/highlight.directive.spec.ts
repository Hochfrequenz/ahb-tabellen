import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HighlightDirective, highlightParts } from './highlight.directive';

@Component({
  imports: [HighlightDirective],
  template: '<span [appHighlight]="value()" [highlightTerm]="term()"></span>',
})
class HostComponent {
  readonly value = signal<string | undefined>('');
  readonly term = signal<string | undefined>(undefined);
}

describe('HighlightDirective', () => {
  const render = (value: string | undefined, term?: string) => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.value.set(value);
    fixture.componentInstance.term.set(term);
    fixture.detectChanges();
    const span = (fixture.nativeElement as HTMLElement).querySelector('span') as HTMLElement;
    return { fixture, span };
  };
  const marks = (element: HTMLElement) =>
    [...element.querySelectorAll('mark')].map(m => m.textContent);

  it.each([
    '<img src=x onerror=alert(1)>',
    '<script>alert(1)</script>',
    '</span><a href="javascript:alert(1)">x</a>',
    'a & b &lt; c &amp; "d" \'e\'',
    'x < 5 und y > 3',
    'erste Zeile\nzweite Zeile',
  ])('shows %j as written, with and without a search term', value => {
    for (const term of [undefined, 'a', '<', '&', '"']) {
      const { span } = render(value, term);
      expect(span.textContent).toBe(value);
      expect([...span.querySelectorAll('*')].every(e => e.tagName === 'MARK')).toBe(true);
    }
  });

  it.each<[string, string, string[]]>([
    ['Format und FORMAT', 'format', ['Format', 'FORMAT']],
    ['[931] Format [932]', '931|Format', ['931', 'Format']],
    ['[1] und [2]', '\\[1\\]', ['[1]']],
    ['a.c abc', 'a.c', ['a.c', 'abc']],
    ['f(x) und (', '(', ['(', '(']],
    ['x<b>y', '<b>', ['<b>']],
    ['R&D', '&', ['&']],
    ['sag "ja"', '"ja"', ['"ja"']],
    ['erste\nzweite', 'erste\\s+zweite', ['erste\nzweite']],
    ['erste\nzweite', 'erste zweite', []],
  ])('marks %j for the term %j', (value, term, expected) => {
    const { span } = render(value, term);
    expect(marks(span)).toEqual(expected);
    expect(span.textContent).toBe(value);
  });

  it('follows changes of the term and of the text', () => {
    const { fixture, span } = render('abc abc', 'b');
    expect(marks(span)).toEqual(['b', 'b']);

    fixture.componentInstance.term.set('');
    fixture.detectChanges();
    expect(marks(span)).toEqual([]);
    expect(span.textContent).toBe('abc abc');

    fixture.componentInstance.value.set(undefined);
    fixture.detectChanges();
    expect(span.childNodes).toHaveLength(0);
  });

  it('marks nothing in an empty text, even for a term that matches emptiness', () => {
    expect(highlightParts('', 'x*')).toEqual([]);
  });
});
