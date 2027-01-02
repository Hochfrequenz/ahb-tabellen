import { Directive, ElementRef, OnChanges, inject, input } from '@angular/core';

export interface HighlightPart {
  text: string;
  match: boolean;
}

/**
 * The search term of the AHB page is read as a case-insensitive regular expression. A term that is
 * none (e.g. a single `(`) is searched as it is written.
 */
export function highlightPattern(term: string): RegExp {
  try {
    return new RegExp(term, 'gi');
  } catch {
    return new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  }
}

/** Splits a text into plain and matching parts, in order. */
export function highlightParts(value: string, term: string | undefined): HighlightPart[] {
  if (!value) return [];
  if (!term) return [{ text: value, match: false }];
  const parts: HighlightPart[] = [];
  let end = 0;
  for (const match of value.matchAll(highlightPattern(term))) {
    if (match.index > end) parts.push({ text: value.slice(end, match.index), match: false });
    parts.push({ text: match[0], match: true });
    end = match.index + match[0].length;
  }
  if (end < value.length) parts.push({ text: value.slice(end), match: false });
  return parts;
}

/**
 * Shows a text in its host element with every hit of the search term in a `<mark>`. It builds text
 * nodes and `<mark>` elements and no HTML, so markup in the text is displayed, never executed.
 *
 * It owns the content of its host: leave the host empty in the template.
 */
@Directive({ selector: '[appHighlight]', standalone: true })
export class HighlightDirective implements OnChanges {
  readonly appHighlight = input.required<string | null | undefined>();
  readonly highlightTerm = input<string | undefined>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  // ngOnChanges, not an effect: the marks must be there when the change detection that set the
  // inputs has run, because the table counts them in the DOM.
  ngOnChanges(): void {
    const document = this.host.ownerDocument;
    this.host.textContent = '';
    for (const part of highlightParts(this.appHighlight() ?? '', this.highlightTerm())) {
      if (part.match) {
        const mark = document.createElement('mark');
        mark.textContent = part.text;
        this.host.append(mark);
      } else if (part.text) {
        this.host.append(part.text);
      }
    }
  }
}
