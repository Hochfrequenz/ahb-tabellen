/**
 * For a button that disappears when pressed: moves the focus to `target`, which stays, so that
 * keyboard and screen reader users keep their place. A click made with the keyboard has `detail`
 * 0; a mouse click leaves the focus alone.
 */
export function focusOnKeyboardClick(event: MouseEvent, target: HTMLElement): void {
  if (event.detail === 0) target.focus({ preventScroll: true });
}
