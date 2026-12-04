import { describe, expect, it } from 'vitest'
import { addMonths, buildMonthModel, feedStale } from './rentLogLogic'
import { buildYearModel } from './rentYearLogic'
import type { RentLogData, RentMonthRow } from './rentLogTypes'

const M = '2026-12-01'
const row = (unit_id: string, period_month: string, status: RentMonthRow['status'], due: number, paid: number, paidOn: string | null = null): RentMonthRow =>
  ({ unit_id, period_month, status, amount_due: due, amount_paid: String(paid), due_on: period_month, grace_end_on: period_month.slice(0, 8) + '05', paid_in_full_on: paidOn })

const data: RentLogData = {
  properties: [{ id: 'p1', name: 'Prop A', address: null }, { id: 'p2', name: null, address: '1 Main St' }],
  units: [
    { id: 'u1', property_id: 'p1', unit_label: 'Unit 1', drive_folder_url: null },
    { id: 'u2', property_id: 'p2', unit_label: 'House', drive_folder_url: null },
  ],
  leases: [{ id: 'l1', unit_id: 'u1', rent_amount: 2500, start_date: '2026-09-01', end_date: '2027-08-31', renewal_outreach_date: '2027-06-01', lease_url: null, tenants: ['T1'] }],
  months: [
    row('u1', '2026-11-01', 'paid_in_grace', 2500, 2500, '2026-11-04'),
    row('u1', '2026-12-01', 'paid_on_time', 2500, 2500, '2026-12-01'),
    row('u2', '2026-12-01', 'due', 2560, 0),
  ],
  payments: [{ id: 'x', unit_id: 'u1', period_month: M, payer_label: 'T1', amount: 2500, received_on: '2026-12-01', proof_drive_url: null, voided_at: null },
    { id: 'v', unit_id: 'u1', period_month: M, payer_label: 'T1', amount: 9, received_on: '2026-12-01', proof_drive_url: null, voided_at: '2026-12-02T00:00:00Z' }],
  messages: [{ unit_id: 'u1', period_month: M, kind: 'invoice', state: 'sent', sent_on: '2026-11-25' }],
  owedLines: [{ unit_id: 'u2', period_month: M, owed: '2560' }],
  ontime: [{ unit_id: 'u1', months_counted: 4, months_on_time: 3 }, { unit_id: 'u2', months_counted: 0, months_on_time: 0 }],
}

describe('rent log month model', () => {
  const m = buildMonthModel(data, M)
  it('keeps each property separate and falls back to address for the name', () => {
    expect(m.properties.map((p) => p.name)).toEqual(['Prop A', '1 Main St'])
    expect(m.properties[0].allPaid).toBe(true)
    expect(m.properties[1].allPaid).toBe(false)
  })
  it('uses the approved status words', () => {
    expect(m.properties[0].rows[0].statusText).toBe('Paid on time · Dec 1')
    expect(m.properties[1].rows[0].statusText).toBe('Due · grace to Dec 5')
  })
  it('builds six dots ending at the selected month, no record is grey', () => {
    expect(m.properties[0].rows[0].dots).toEqual(['n', 'n', 'n', 'n', 'y', 'g'])
  })
  it('owed comes from owed lines, voided payments are hidden', () => {
    expect(m.properties[1].rows[0].owed).toBe(2560)
    expect(m.properties[0].rows[0].payments.map((p) => p.id)).toEqual(['x'])
  })
  it('message state carries its own sent date, default none', () => {
    expect(m.properties[0].rows[0].messages.invoice).toEqual({ state: 'sent', sent_on: '2026-11-25' })
    expect(m.properties[0].rows[0].messages.receipt.state).toBe('none')
  })
  it('totals and on-time rate, missing history is not 0%', () => {
    expect(m.totals).toMatchObject({ expected: 5060, collected: 2500, owed: 2560, unitsPaid: 1, units: 2, owedUnits: 1, onTimeRate: 75 })
    expect(buildMonthModel({ ...data, ontime: [] }, M).totals.onTimeRate).toBeNull()
  })
  it('due-not-paid is an outlined dot, no record stays grey', () => {
    expect(buildMonthModel({ ...data, months: [row('u2', '2026-12-01', 'due', 2560, 0)] }, M).properties[1].rows[0].dots).toEqual(['n', 'n', 'n', 'n', 'n', 'o'])
  })
  it('future month with an active lease is Due, not No record', () => {
    const f = buildMonthModel(data, '2027-01-01')
    expect(f.properties[0].rows[0].statusText).toBe('Due')
    expect(f.properties[0].rows[0].dots[5]).toBe('o')
    expect(f.properties[1].rows[0].statusText).toBe('No rent record')
  })
  it('ended lease adds no expected rent and is not counted as a unit', () => {
    const d3 = { ...data, leases: [{ ...data.leases[0], end_date: '2027-02-12' }] }
    const m3 = buildMonthModel(d3, '2027-03-01')
    expect(m3.properties[0].rows[0].rent).toBe(0)
    expect(m3.totals.expected).toBe(0)
    expect(m3.totals.units).toBe(0)
    expect(buildMonthModel(data, '2026-12-01').totals.units).toBe(2)
  })
  it('newest stamp decides: old month stale, current month fresh shows no notice', () => {
    const d2 = { ...data, months: [{ ...row('u1', '2026-05-01', 'paid_on_time', 2500, 2500), computed_at: '2026-05-02T00:00:00Z' }, { ...row('u1', '2026-12-01', 'paid_on_time', 2500, 2500), computed_at: '2026-12-03T10:00:00Z' }] }
    const m2 = buildMonthModel(d2, M)
    expect(m2.computedAt).toBe('2026-12-03T10:00:00Z')
    expect(feedStale(m2.computedAt, Date.parse('2026-12-03T12:00:00Z'))).toBe(false)
  })
  it('feed is stale after 36 hours of computed_at', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    expect(feedStale('2026-12-02T12:00:00Z', now)).toBe(false)
    expect(feedStale('2026-12-01T23:00:00Z', now)).toBe(true)
    expect(feedStale(null, now)).toBe(false)
  })
  it('month arithmetic crosses year ends', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addMonths('2026-01-01', -2)).toBe('2025-11-01')
  })
  it('lease within 90 days shows a strip item and a row chip, others do not', () => {
    const d4 = { ...data, leases: [{ ...data.leases[0], end_date: '2027-02-12', rent_amount: 2500, renewal_outreach_date: '2026-11-13' }] }
    const m4 = buildMonthModel(d4, M, '2026-12-03')
    expect(m4.leaseEnds).toHaveLength(1)
    expect(m4.leaseEnds[0]).toMatchObject({ propertyName: 'Prop A', unitLabel: 'Unit 1', days: 71, rent: 2500, endDate: '2027-02-12' })
    expect(m4.properties[0].rows[0].leaseEnd?.days).toBe(71)
    expect(buildMonthModel(d4, M, '2026-10-01').leaseEnds).toHaveLength(0)
    expect(buildMonthModel(d4, M, '2027-02-13').leaseEnds).toHaveLength(0)
    expect(buildMonthModel(data, M, '2026-12-03').leaseEnds).toHaveLength(0)
  })
  it('year view: twelve dots, on-time rate, outlined for future leased months', () => {
    const y = buildYearModel({ properties: data.properties, units: data.units, leases: data.leases, months: data.months }, 2026, '2026-12-03')
    const u1 = y[0].rows[0]
    expect(u1.dots).toEqual(['n', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'y', 'g'])
    expect(u1.rate).toBe(50)
    expect(u1.labels[11]).toBe('Dec: on time')
    const y27 = buildYearModel({ properties: data.properties, units: data.units, leases: data.leases, months: [] }, 2027, '2026-12-03')
    expect(y27[0].rows[0].dots).toEqual(['o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'n', 'n', 'n', 'n'])  // lease ends Aug 31 2027
    expect(y27[0].rows[0].rate).toBeNull()
    expect(y27[1].rows[0].dots.every((d) => d === 'n')).toBe(true)
  })
})
