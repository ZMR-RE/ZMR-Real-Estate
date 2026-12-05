import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Guards the sticky-header offset: the page-level rule `.app-main:has(.tab-bar) thead th` must not apply inside
// the usage table box. This reads the stylesheet text; it does not replace a scrolled-header check in a browser.
describe('usage table sticky header', () => {
  const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
  it('has an override at least as specific as the page-level offset rule', () => {
    expect(css).toMatch(/\.app-main:has\(\.tab-bar\) \.usage-table thead th\s*\{\s*top: 0;/)
  })
})
