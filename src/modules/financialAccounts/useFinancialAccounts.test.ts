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
const useRender = (p?: string, l?: string) => { cursor = 0; effects.length = 0; return useFinancialAccounts(p, l) }

beforeEach(() => { states.length = 0; listProperty.mockReset(); listLlc.mockReset() })

describe('useFinancialAccounts load errors', () => {
  it('a failed read clears rows from a previous successful read and sets loadError', async () => {
    listProperty.mockResolvedValueOnce({ data: [{ id: 'a', archived: false }], error: null })
    await useRender(P1).refresh()
    expect(useRender(P1).accounts).toHaveLength(1)
    listProperty.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    await useRender(P2).refresh()
    const h = useRender(P2)
    expect(h.loadError).toBe('boom')
    expect(h.accounts).toEqual([])
  })

  it('an LLC-scope read error lands in loadError (the field the Shared block reads) and clears rows', async () => {
    const L = '44444444-4444-4444-8444-444444444444'
    listLlc.mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } })
    await useRender(undefined, L).refresh()
    const h = useRender(undefined, L)
    expect(h.loadError).toBe('permission denied')
    expect(h.accounts).toEqual([])
    expect(h.error).toBeNull()
  })

  it('unset scope makes no request and no error', async () => {
    await useRender(undefined, undefined).refresh()
    const h = useRender(undefined, undefined)
    expect(listProperty).not.toHaveBeenCalled()
    expect(listLlc).not.toHaveBeenCalled()
    expect(h.loadError).toBeNull()
    expect(h.loading).toBe(false)
  })

  it('add on unset scope does not leave saving stuck', async () => {
    await useRender(undefined, undefined).add({ account_type: 'bank', nickname: 'x', last_four: '0000' })
    const h = useRender(undefined, undefined)
    expect(h.saving).toBe(false)
    expect(h.error).toMatch(/Choose a property/)
  })
})
