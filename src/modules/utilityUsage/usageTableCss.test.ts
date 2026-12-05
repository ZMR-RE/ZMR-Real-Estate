/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Guards two layout rules by reading the stylesheet text. This does not replace a scrolled-header or
// chart-baseline check in a browser.
const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8')

describe('usage layout rules', () => {
  it('stylesheet was actually read', () => {
    expect(css.length).toBeGreaterThan(1000)
  })
  it('sticky header override is at least as specific as the page-level offset rule', () => {
    expect(css).toMatch(/\.app-main:has\(\.tab-bar\) \.usage-table thead th\s*\{\s*top: 0;/)
  })
  it('the newest chart label stays in the normal flow so every bar shares one baseline', () => {
    const block = css.match(/\.usage-chart-col\.is-last \.usage-chart-label \{[^}]*\}/)?.[0] ?? ''
    expect(block).not.toBe('')
    expect(block).not.toMatch(/position:\s*absolute/)
  })
})
