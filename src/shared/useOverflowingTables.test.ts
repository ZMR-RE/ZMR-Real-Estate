import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markOverflowingTables, observeOverflowingTables, OVERFLOW_TOLERANCE_PX } from './useOverflowingTables'

// vitest runs in the node environment (vitest.config.ts), so these tests use
// small fakes for the DOM pieces the hook touches instead of a browser.
function fakeWrapper(scrollWidth: number, clientWidth: number) {
  const classes = new Set<string>()
  return {
    scrollWidth,
    clientWidth,
    classList: {
      toggle: (name: string, force: boolean) => {
        if (force) classes.add(name)
        else classes.delete(name)
      },
    },
    has: (name: string) => classes.has(name),
  }
}

function fakeBox(wrappers: ReturnType<typeof fakeWrapper>[]) {
  const listeners = new Map<string, { fn: () => void; capture: boolean }>()
  const captureOf = (options?: boolean | { capture?: boolean }) => (typeof options === 'object' ? !!options.capture : !!options)
  return {
    querySelectorAll: (selector: string) => (selector === '.table-scroll' ? wrappers : []),
    addEventListener: (type: string, fn: () => void, options?: boolean | { capture?: boolean }) =>
      listeners.set(type, { fn, capture: captureOf(options) }),
    removeEventListener: (type: string) => listeners.delete(type),
    listeners,
    // Models the browser's event path for an event fired on a descendant of the box
    // (a nested <details>): `toggle` does not bubble, so only a capture-phase listener
    // on the box is reached. Listeners registered without capture are skipped.
    dispatchFromDescendant: (type: string, bubbles: boolean) => {
      const entry = listeners.get(type)
      if (entry && (entry.capture || bubbles)) entry.fn()
    },
  }
}

describe('markOverflowingTables', () => {
  it('marks only wrappers whose table is wider than the wrapper', () => {
    const fits = fakeWrapper(600, 600)
    const wide = fakeWrapper(900, 600)
    markOverflowingTables(fakeBox([fits, wide]) as never)
    expect(fits.has('is-overflowing')).toBe(false)
    expect(wide.has('is-overflowing')).toBe(true)
  })

  it('treats a gap of 1px (rounding) as fitting and 2px as overflowing', () => {
    expect(OVERFLOW_TOLERANCE_PX).toBe(1)
    const rounding = fakeWrapper(601, 600)
    const real = fakeWrapper(602, 600)
    markOverflowingTables(fakeBox([rounding, real]) as never)
    expect(rounding.has('is-overflowing')).toBe(false)
    expect(real.has('is-overflowing')).toBe(true)
  })

  it('clears the mark once the table fits again', () => {
    const wrapper = fakeWrapper(900, 600)
    const box = fakeBox([wrapper]) as never
    markOverflowingTables(box)
    expect(wrapper.has('is-overflowing')).toBe(true)
    wrapper.scrollWidth = 600
    markOverflowingTables(box)
    expect(wrapper.has('is-overflowing')).toBe(false)
  })
})

describe('observeOverflowingTables', () => {
  let mutationCallback: (() => void) | null
  let mutationOptions: Record<string, unknown> | null
  let resizeCallback: (() => void) | null
  const disconnects = { mutation: 0, resize: 0 }

  beforeEach(() => {
    mutationCallback = null
    mutationOptions = null
    resizeCallback = null
    disconnects.mutation = 0
    disconnects.resize = 0
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          resizeCallback = cb
        }
        observe() {}
        disconnect() {
          disconnects.resize += 1
        }
      },
    )
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(cb: () => void) {
          mutationCallback = cb
        }
        observe(_box: unknown, options: Record<string, unknown>) {
          mutationOptions = options
        }
        disconnect() {
          disconnects.mutation += 1
        }
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('marks tables immediately and again on resize', () => {
    const wrapper = fakeWrapper(900, 600)
    const stop = observeOverflowingTables(fakeBox([wrapper]) as never)
    expect(wrapper.has('is-overflowing')).toBe(true)
    wrapper.scrollWidth = 500
    resizeCallback?.()
    expect(wrapper.has('is-overflowing')).toBe(false)
    stop()
  })

  it('re-checks when cell text changes in place (characterData) and batches bursts', async () => {
    const wrapper = fakeWrapper(600, 600)
    const box = fakeBox([wrapper])
    const querySpy = vi.spyOn(box, 'querySelectorAll')
    const stop = observeOverflowingTables(box as never)
    expect(mutationOptions).toMatchObject({ characterData: true, childList: true, subtree: true })
    querySpy.mockClear()

    wrapper.scrollWidth = 900
    mutationCallback?.()
    mutationCallback?.()
    mutationCallback?.()
    expect(wrapper.has('is-overflowing')).toBe(false)
    await Promise.resolve()
    expect(wrapper.has('is-overflowing')).toBe(true)
    expect(querySpy).toHaveBeenCalledTimes(1)
    stop()
  })

  it('re-checks on <details> toggle and cleans everything up', () => {
    const wrapper = fakeWrapper(600, 600)
    const box = fakeBox([wrapper])
    const stop = observeOverflowingTables(box as never)
    wrapper.scrollWidth = 900
    box.listeners.get('toggle')?.fn()
    expect(wrapper.has('is-overflowing')).toBe(true)
    stop()
    expect(box.listeners.has('toggle')).toBe(false)
    expect(disconnects).toEqual({ mutation: 1, resize: 1 })
  })
})

describe('nested <details> toggle (ZMRRE-141)', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('registers the toggle listener in the capture phase', () => {
    const box = fakeBox([fakeWrapper(600, 600)])
    const stop = observeOverflowingTables(box as never)
    expect(box.listeners.get('toggle')?.capture).toBe(true)
    stop()
  })

  it('re-checks when a non-bubbling toggle fires on a <details> inside the box', () => {
    const wrapper = fakeWrapper(600, 600)
    const box = fakeBox([wrapper])
    const stop = observeOverflowingTables(box as never)
    wrapper.scrollWidth = 900
    box.dispatchFromDescendant('toggle', false)
    expect(wrapper.has('is-overflowing')).toBe(true)
    stop()
  })
})

describe('bill table width floor (ZMRRE-141)', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

  it('keeps the 780px floor while a usage table is marked is-overflowing', () => {
    // The shared marked-table rule sets min-width: 100%. Without this override it out-ranks
    // `.usage-table table { min-width: 780px }`, the floor disappears while marked, the
    // table can fit, the mark clears, the floor returns, and the mark flips on and off.
    expect(css).toMatch(/\.table-scroll\.is-overflowing\.usage-table table\s*\{\s*min-width:\s*780px;\s*\}/)
    const shared = css.indexOf('.table-scroll.is-overflowing table')
    const override = css.indexOf('.table-scroll.is-overflowing.usage-table table { min-width: 780px')
    expect(shared).toBeGreaterThan(-1)
    expect(override).toBeGreaterThan(shared)
  })
})
