import { beforeEach, describe, expect, it, vi } from 'vitest'

// Node-only suite: stub react so the hook body can be driven directly.
const states: unknown[] = []
let cursor = 0
const effects: Array<() => void> = []
vi.mock('react', () => ({
  useState: (init: unknown) => {
    const i = cursor++
    if (!(i in states)) states[i] = init
    return [states[i], (v: unknown) => { states[i] = typeof v === 'function' ? (v as (p: unknown) => unknown)(states[i]) : v }]
  },
  useCallback: (f: unknown) => f,
  useEffect: (f: () => void) => { effects.push(f) },
}))
vi.mock('../../shared/auth/AuthContext', () => ({ useAuth: () => ({ accountId: '11111111-1111-4111-8111-111111111111' }) }))
const listProperty = vi.fn()
const listLlc = vi.fn()
vi.mock('./financialAccountsQueries', () => ({
  listPropertyFinancialAccounts: (...a: unknown[]) => listProperty(...a),
  listLlcFinancialAccounts: (...a: unknown[]) => listLlc(...a),
  createFinancialAccount: vi.fn(),
  updateFinancialAccount: vi.fn(),
  setFinancialAccountArchived: vi.fn(),
  isValidLastFour: () => true,
}))

import { useFinancialAccounts } from './useFinancialAccounts'

const P1 = '22222222-2222-4222-8222-222222222222'
const P2 = '33333333-3333-4333-8333-333333333333'
const render = (p?: string, l?: string) => { cursor = 0; effects.length = 0; return useFinancialAccounts(p, l) }

beforeEach(() => { states.length = 0; listProperty.mockReset(); listLlc.mockReset() })

describe('useFinancialAccounts load errors', () => {
  it('a failed read clears rows from a previous successful read and sets loadError', async () => {
    listProperty.mockResolvedValueOnce({ data: [{ id: 'a', archived: false }], error: null })
    await render(P1).refresh()
    expect(render(P1).accounts).toHaveLength(1)
    listProperty.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    await render(P2).refresh()
    const h = render(P2)
    expect(h.loadError).toBe('boom')
    expect(h.accounts).toEqual([])
  })

  it('unset scope makes no request and no error', async () => {
    await render(undefined, undefined).refresh()
    const h = render(undefined, undefined)
    expect(listProperty).not.toHaveBeenCalled()
    expect(listLlc).not.toHaveBeenCalled()
    expect(h.loadError).toBeNull()
    expect(h.loading).toBe(false)
  })

  it('add on unset scope does not leave saving stuck', async () => {
    await render(undefined, undefined).add({ account_type: 'bank', nickname: 'x', last_four: '0000' })
    const h = render(undefined, undefined)
    expect(h.saving).toBe(false)
    expect(h.error).toMatch(/Choose a property/)
  })
})
