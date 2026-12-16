import { Pipe, PipeTransform } from '@angular/core';

export interface HighlightPart {
  text: string;
  match: boolean;
}

/**
 * Splits a cell value into plain and matching parts, so that the searched term can be rendered as
 * `<mark>` without innerHTML. It follows the rules of the search itself (`convertToLikePattern` in
 * `src/server/repository/ahb.ts`): case-insensitive; without `*` the term may be anywhere; with `*`
 * the value has to start with the text before the first `*` and contain the others in this order.
 */
@Pipe({ name: 'highlightParts', standalone: true })
export class HighlightPartsPipe implements PipeTransform {
  transform(value: string, query: string): HighlightPart[] {
    const parts: HighlightPart[] = [];
    let end = 0;
    for (const [from, to] of findMatches(value.toLowerCase(), query.trim().toLowerCase())) {
      if (from > end) parts.push({ text: value.slice(end, from), match: false });
      parts.push({ text: value.slice(from, to), match: true });
      end = to;
    }
    if (end < value.length) parts.push({ text: value.slice(end), match: false });
    return parts;
  }
}

/** Start and end of every match, in order and without overlaps. */
function findMatches(value: string, term: string): [number, number][] {
  const segments = term.split('*');
  const texts = segments.filter(segment => segment !== '');
  const matches: [number, number][] = [];

  // `abc` and `*abc*` mean the same: mark every occurrence.
  if (texts.length === 1 && (segments.length === 1 || segments[0] === '')) {
    const [text] = texts;
    for (let at = value.indexOf(text); at !== -1; at = value.indexOf(text, at + text.length)) {
      matches.push([at, at + text.length]);
    }
    return matches;
  }

  if (!value.startsWith(segments[0])) return [];
  let position = 0;
  for (const text of texts) {
    const at = value.indexOf(text, position);
    if (at === -1) return [];
    position = at + text.length;
    matches.push([at, position]);
  }
  return matches;
}
