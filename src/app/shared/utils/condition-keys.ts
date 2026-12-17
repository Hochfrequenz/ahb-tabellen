/**
 * The keys the conditions column and the texts of the Bedingung page contain: a condition
 * (`[931]`), a package (`[2P]`) or a UB condition (`[UB1]`). The column never carries a
 * cardinality (`[2P0..1]` belongs to the expression column and does not match).
 */
const CONDITION_KEY_TOKEN = /\[(\d+P?|UB\d+)\]/g;

export interface ConditionTextPart {
  /** The text of the part, as it stands in the source (a key part includes its brackets). */
  text: string;
  /** The key without brackets, for a part that is a key. */
  key?: string;
}

/** Splits a text at its `[N]`, `[NP]` and `[UBN]` tokens; joined again, the parts are the text. */
export function splitConditionKeys(text: string): ConditionTextPart[] {
  const parts: ConditionTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(CONDITION_KEY_TOKEN)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: match[0], key: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export type ConditionKeyKind = 'condition' | 'package' | 'ub';

export function conditionKeyKind(key: string): ConditionKeyKind {
  if (key.startsWith('UB')) return 'ub';
  return key.endsWith('P') ? 'package' : 'condition';
}

/**
 * The AHB page's `?query=` for a key: that parameter is a regular expression, so the brackets
 * are escaped. The key comes from {@link splitConditionKeys} or the API, never from free input.
 */
export function ahbSearchQueryForKey(key: string): string {
  return `\\[${key}\\]`;
}
