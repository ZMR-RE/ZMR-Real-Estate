import { useEffect, type RefObject } from 'react'

// ZMRRE-137: marks each `.table-scroll` inside a box with `is-overflowing`
// only while its table is wider than the wrapper. The CSS makes only those
// wrappers scroll sideways, so tables that fit keep their page-level sticky
// header (CLAUDE.md Sticky/frozen headers).
export function useOverflowingTables(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const update = () => {
      box.querySelectorAll<HTMLElement>('.table-scroll').forEach((wrapper) => {
        wrapper.classList.toggle('is-overflowing', wrapper.scrollWidth > wrapper.clientWidth + 1)
      })
    }
    update()
    const resizeObserver = new ResizeObserver(update)
    resizeObserver.observe(box)
    const mutationObserver = new MutationObserver(update)
    mutationObserver.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    box.addEventListener('toggle', update)
    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      box.removeEventListener('toggle', update)
    }
  }, [ref])
}
