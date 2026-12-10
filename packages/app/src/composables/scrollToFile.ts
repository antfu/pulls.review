import { scrollBehavior } from '../state/smooth-scroll'

const MAX_CORRECTIONS = 5
const TOLERANCE_PX = 2
const SMOOTH_MAX_VIEWPORTS = 3
const pendingScrolls = new WeakMap<EventTarget, () => void>()

/**
 * Scrolls to an element using `smooth` for nearby targets (within `SMOOTH_MAX_VIEWPORTS`)
 * and `instant` for long jumps so the browser doesn't animate across dozens of virtualized
 * diffs. Diffs above the target can still grow as they enter view, so each `scrollend`
 * re-aims until the element sits at its scroll-margin.
 */
export function scrollToElement(element: Element | null | undefined) {
  if (!element)
    return
  // The embed scrolls within its drawer, below the toolbar. On the site, the
  // document scrollport starts at the viewport top instead.
  let scroller = element.parentElement
  while (scroller && scroller !== element.ownerDocument.scrollingElement && !/auto|scroll|overlay/.test(getComputedStyle(scroller).overflowY))
    scroller = scroller.parentElement
  if (scroller === element.ownerDocument.scrollingElement)
    scroller = null

  const scrollTarget = scroller ?? element.ownerDocument
  const stopPrevious = pendingScrolls.get(scrollTarget)
  stopPrevious?.()
  const getDelta = () => {
    const top = scroller ? scroller.getBoundingClientRect().top + scroller.clientTop : 0
    const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop)
    return element.getBoundingClientRect().top - top - margin
  }
  const isSettled = () => Math.abs(getDelta()) <= TOLERANCE_PX
  const getBehavior = (): ScrollBehavior => {
    if (scrollBehavior.value === 'instant')
      return 'instant'
    const viewportHeight = scroller ? scroller.clientHeight : (element.ownerDocument.defaultView?.innerHeight ?? 0)
    const distance = Math.abs(getDelta())
    return viewportHeight > 0 && Number.isFinite(distance) && distance > viewportHeight * SMOOTH_MAX_VIEWPORTS
      ? 'instant'
      : scrollBehavior.value
  }

  let corrections = 0
  function stop() {
    scrollTarget.removeEventListener('scrollend', onScrollEnd, { capture: true })
    pendingScrolls.delete(scrollTarget)
  }
  function onScrollEnd() {
    if (isSettled() || corrections++ >= MAX_CORRECTIONS) {
      stop()
      return
    }
    element!.scrollIntoView({ behavior: getBehavior(), block: 'start' })
  }

  if (isSettled()) {
    // A new command also aborts the previous native smooth-scroll animation.
    if (stopPrevious)
      element.scrollIntoView({ behavior: scrollBehavior.value, block: 'start' })
    return
  }
  pendingScrolls.set(scrollTarget, stop)
  scrollTarget.addEventListener('scrollend', onScrollEnd, { capture: true })
  element.scrollIntoView({ behavior: getBehavior(), block: 'start' })
}

/**
 * Scrolls to the non-sticky `[data-file-start]` marker of a file (its own header is
 * sticky, so its rect doesn't follow the file once stuck).
 */
export function scrollToFile(root: ParentNode, sha: string) {
  scrollToElement(root.querySelector(`[data-file-start="${sha}"]`))
}
