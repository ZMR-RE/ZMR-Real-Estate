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
  const listeners = new Map<string, () => void>()
  return {
    querySelectorAll: (selector: string) => (selector === '.table-scroll' ? wrappers : []),
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
    listeners,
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
    box.listeners.get('toggle')?.()
    expect(wrapper.has('is-overflowing')).toBe(true)
    stop()
    expect(box.listeners.has('toggle')).toBe(false)
    expect(disconnects).toEqual({ mutation: 1, resize: 1 })
  })
})
