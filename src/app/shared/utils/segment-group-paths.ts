/**
 * Segment group membership by `id_path`, shared by the AHB table's segment group brackets
 * (frontend) and the AHB↔MIG matcher (server). No Angular imports: the server compiles it too.
 *
 * A row belongs to an open group whose path its own `id_path` starts with
 * (`SG4>SG8+Z79>SEQ>…` lies in `SG4>SG8+Z79>`). A group that repeats without a qualifier has
 * `#n` on its header only (`SG29>#1`, `SG29>#2`; the rows inside are `SG29>LIN>…`), so the `#n`
 * is ignored for membership, and a new header with the same path closes the previous repeat.
 */

/** `SG29>#2` → `SG29>`: the prefix the rows of a group start with. */
export const memberPrefix = (idPath: string): string => idPath.replace(/#\d+$/, '');

/** A header of a group that repeats without qualifier: `SG29>#2`. */
export const isRepeatHeader = (idPath: string): boolean => /#\d+$/.test(idPath);

/**
 * Closes the open groups a line does not lie in: pops off `open` (outermost first) each group
 * whose prefix the line's `idPath` doesn't start with, and, for a group header, a group with
 * the header's own prefix (its previous repeat, `SG29>#1` before `SG29>#2`).
 */
export function closeGroups<T>(
  open: T[],
  prefixOf: (group: T) => string,
  idPath: string,
  isHeader: boolean
): void {
  const own = isHeader ? memberPrefix(idPath) : undefined;
  while (open.length > 0) {
    const top = prefixOf(open[open.length - 1]);
    if (idPath.startsWith(top) && top !== own) return;
    open.pop();
  }
}
