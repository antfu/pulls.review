const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/**
 * Outside a shadow root, an event's `target` is the shadow host, so GitHub's shortcut
 * handlers on `document` can't tell that the key was typed into one of our text fields,
 * and run the shortcut instead. Keep those events inside the root. Escape still gets
 * out: the embed's own overlays listen for it on `document`.
 */
export function keepTypingInside(shadowRoot: ShadowRoot): void {
  function onKey(event: Event) {
    if ((event as KeyboardEvent).key === 'Escape')
      return
    // Not `event.target`: a nested shadow root (pierre's diffs) retargets that too.
    const field = event.composedPath()[0] as Partial<Element> | undefined
    if (field?.closest?.(EDITABLE_SELECTOR))
      event.stopPropagation()
  }
  for (const type of ['keydown', 'keypress', 'keyup'])
    shadowRoot.addEventListener(type, onKey)
}
