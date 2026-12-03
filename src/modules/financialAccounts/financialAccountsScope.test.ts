import { beforeEach, describe, expect, it, vi } from 'vitest'

const listProperty = vi.fn()
const listLlc = vi.fn()

vi.mock('./financialAccountsQueries', () => ({
  listPropertyFinancialAccounts: (...a: unknown[]) => listProperty(...a),
  listLlcFinancialAccounts: (...a: unknown[]) => listLlc(...a),
}))

import { isValidUuid, readScopedFinancialAccounts } from './financialAccountsScope'

const ACCOUNT = '11111111-1111-4111-8111-111111111111'
const PROPERTY = '22222222-2222-4222-8222-222222222222'
const LLC_A = '33333333-3333-4333-8333-333333333333'
const LLC_B = '44444444-4444-4444-8444-444444444444'

const row = (id: string, llc: string | null, prop: string | null) => ({
  id,
  property_id: prop,
  llc_id: llc,
  account_type: 'bank' as const,
  nickname: 'ZMR-TEST',
  last_four: '0000',
  archived: false,
})

beforeEach(() => {
  listProperty.mockReset()
  listLlc.mockReset()
})

describe('readScopedFinancialAccounts', () => {
  it('valid property scope returns that property accounts', async () => {
    listProperty.mockResolvedValue({ data: [row('a', null, PROPERTY)], error: null })
    const r = await readScopedFinancialAccounts(ACCOUNT, PROPERTY, undefined)
    expect(r).toEqual({ status: 'ok', accounts: [row('a', null, PROPERTY)] })
    expect(listProperty).toHaveBeenCalledWith(ACCOUNT, PROPERTY)
    expect(listLlc).not.toHaveBeenCalled()
  })

  it('valid LLC scope queries only that LLC (correct business)', async () => {
    listLlc.mockImplementation(async (_acct: string, llc: string) => ({
      data: llc === LLC_A ? [row('a', LLC_A, null)] : [row('b', LLC_B, null)],
      error: null,
    }))
    const r = await readScopedFinancialAccounts(ACCOUNT, undefined, LLC_A)
    expect(r).toEqual({ status: 'ok', accounts: [row('a', LLC_A, null)] })
    expect(listLlc).toHaveBeenCalledTimes(1)
    expect(listLlc).toHaveBeenCalledWith(ACCOUNT, LLC_A)
  })

  it.each([
    ['undefined', undefined, undefined],
    ['null', null, null],
    ['empty string', '', ''],
  ])('unset scope (%s) is explicit unset with zero requests', async (_n, p, l) => {
    const r = await readScopedFinancialAccounts(ACCOUNT, p, l)
    expect(r).toEqual({ status: 'unset' })
    expect(listProperty).not.toHaveBeenCalled()
    expect(listLlc).not.toHaveBeenCalled()
  })

  it.each([
    ['the string "undefined"', 'undefined'],
    ['not a uuid', 'abc'],
    ['injection-like', `${LLC_A},llc_id.eq.${LLC_B}`],
  ])('malformed LLC id (%s) is an error with zero requests', async (_n, bad) => {
    const r = await readScopedFinancialAccounts(ACCOUNT, undefined, bad)
    expect(r.status).toBe('error')
    expect(listLlc).not.toHaveBeenCalled()
  })

  it('malformed property id and malformed account id are errors with zero requests', async () => {
    expect((await readScopedFinancialAccounts(ACCOUNT, 'nope')).status).toBe('error')
    expect((await readScopedFinancialAccounts('nope', PROPERTY)).status).toBe('error')
    expect(listProperty).not.toHaveBeenCalled()
  })

  it('denied (RLS/permission) error is error, not empty success', async () => {
    listLlc.mockResolvedValue({ data: [], error: { message: 'permission denied for table property_financial_accounts' } })
    const r = await readScopedFinancialAccounts(ACCOUNT, undefined, LLC_A)
    expect(r).toEqual({ status: 'error', message: 'permission denied for table property_financial_accounts' })
  })

  it('null data WITH an error stays an error', async () => {
    listProperty.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect(await readScopedFinancialAccounts(ACCOUNT, PROPERTY)).toEqual({ status: 'error', message: 'boom' })
  })

  it('network failure surfaced by the client as error is not empty', async () => {
    listLlc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    expect((await readScopedFinancialAccounts(ACCOUNT, undefined, LLC_A)).status).toBe('error')
  })

  it('null data without an error is an empty ok list', async () => {
    listProperty.mockResolvedValue({ data: null, error: null })
    expect(await readScopedFinancialAccounts(ACCOUNT, PROPERTY)).toEqual({ status: 'ok', accounts: [] })
  })
})

describe('isValidUuid', () => {
  it('accepts uuids and rejects others', () => {
    expect(isValidUuid(LLC_A)).toBe(true)
    expect(isValidUuid('undefined')).toBe(false)
    expect(isValidUuid('')).toBe(false)
  })
})
