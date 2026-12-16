// Redraws that keep the user's place. Live updates (agent status, a new export, a setting) redraw
// toolbars and drawers by replacing their children; a focused field that is removed from the page
// loses focus, so typing stopped mid-word. Two tools: keep the field itself in place
// (`replaceAround`), or find its replacement afterwards and restore focus, caret and text (`keepFocus`).

/**
 * Makes `parent`'s children `[...before, keep, ...after]` without ever detaching `keep`, so its
 * focus, caret, typed text and any IME composition stay as they are.
 */
export function replaceAround(parent, keep, before = [], after = []) {
  if (keep.parentNode !== parent) parent.replaceChildren(keep)
  for (const node of [...parent.childNodes]) if (node !== keep) node.remove()
  keep.before(...before.filter(Boolean))
  keep.after(...after.filter(Boolean))
}

/** Text, caret and selection of a field that has them (text, search, textarea); null otherwise. */
function textState(field) {
  if (typeof field.value !== 'string' || field.selectionStart === null || field.selectionStart === undefined) return null
  return { value: field.value, start: field.selectionStart, end: field.selectionEnd, dir: field.selectionDirection ?? 'none' }
}

/** The element in `root` that stands for `label` (its aria-label) after a redraw. */
function findByLabel(root, label) {
  for (const node of root.querySelectorAll('[aria-label]')) if (node.getAttribute('aria-label') === label) return node
  return null
}

/**
 * Runs `draw()`, which may replace `root`'s children. When focus was inside `root` on an element
 * with an aria-label and that element is gone, focuses its replacement (same aria-label) and
 * restores the typed text, caret and selection.
 */
export function keepFocus(root, draw) {
  const active = root.ownerDocument?.activeElement
  const label = active && active !== root && root.contains(active) ? active.getAttribute('aria-label') : null
  if (!label) return draw()
  const text = textState(active)
  const out = draw()
  if (active.isConnected) return out
  const next = findByLabel(root, label)
  if (!next) return out
  if (text && textState(next) && next.value !== text.value) next.value = text.value
  next.focus({ preventScroll: true })
  if (text && textState(next)) next.setSelectionRange(text.start, text.end, text.dir)
  return out
}
