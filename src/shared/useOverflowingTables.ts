import { useEffect, type RefObject } from 'react'

// ZMRRE-137: marks each `.table-scroll` inside a box with `is-overflowing`
// only while its table is wider than the wrapper. The CSS makes only those
// wrappers scroll sideways, so tables that fit keep their page-level sticky
// header (CLAUDE.md Sticky/frozen headers).
//
// ZMRRE-140: AppShell also runs this once over the whole page area, so a wide
// table that is NOT inside a collapsible box (Action queue > Reconciliation,
// Settings tables) scrolls inside its own wrapper instead of widening the page.
//
// Tolerance: scrollWidth and clientWidth are rounded to whole pixels, so a
// table whose last column ends exactly at the edge can differ by 1px from
// rounding alone. A gap of 1px or less counts as "fits"; anything larger
// scrolls. This is deliberate, not a gap.
export const OVERFLOW_TOLERANCE_PX = 1

export function markOverflowingTables(box: HTMLElement) {
  box.querySelectorAll<HTMLElement>('.table-scroll').forEach((wrapper) => {
    wrapper.classList.toggle('is-overflowing', wrapper.scrollWidth > wrapper.clientWidth + OVERFLOW_TOLERANCE_PX)
  })
}

// Observes the box and re-marks its tables on resize, structure change, class
// change, in-place text change (characterData: cell text rewritten without
// touching the DOM structure, e.g. a longer value replacing a shorter one) and
// <details> toggle. Mutation bursts are coalesced into one pass per microtask.
export function observeOverflowingTables(box: HTMLElement) {
  const update = () => markOverflowingTables(box)
  let pending = false
  const scheduleUpdate = () => {
    if (pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      update()
    })
  }
  update()
  const resizeObserver = new ResizeObserver(update)
  resizeObserver.observe(box)
  const mutationObserver = new MutationObserver(scheduleUpdate)
  mutationObserver.observe(box, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
    characterData: true,
  })
  // `toggle` does not bubble, so a <details> inside the box only reaches this listener in the capture phase.
  box.addEventListener('toggle', update, { capture: true })
  return () => {
    resizeObserver.disconnect()
    mutationObserver.disconnect()
    box.removeEventListener('toggle', update, { capture: true })
  }
}

export function useOverflowingTables(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = ref.current
    if (!box) return
    return observeOverflowingTables(box)
  }, [ref])
}
