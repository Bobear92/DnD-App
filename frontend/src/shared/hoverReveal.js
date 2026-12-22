/**
 * Controls that appear only when a card or row is hovered (delete, edit, sharing buttons).
 *
 * A touchscreen has no hover, so a bare `opacity-0 group-hover:opacity-100` control can never be
 * reached on a phone or tablet. This one class string is the shared fallback:
 * - a mouse (fine pointer) keeps the hover reveal, plus keyboard focus reveals it;
 * - a touch device (coarse pointer) always shows the control.
 *
 * Use it on the control (or the wrapper of the controls) inside a `group` element:
 *   <div className={cn('absolute top-2 right-2 flex gap-1', HOVER_REVEAL)}>
 *
 * The responsive guard (src/test/responsiveGuard.test.js) fails any new `opacity-0` +
 * `group-hover:` without `pointer-coarse:`, so this is the way to write one.
 */
export const HOVER_REVEAL =
  'opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 transition-opacity';
