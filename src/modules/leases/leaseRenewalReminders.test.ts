import { describe, expect, it } from 'vitest'
import { buildRenewalReminder, isDuplicateReminderError } from './leaseRenewalReminders'

describe('lease renewal reminder helpers', () => {
  it('treats only unique violations as already-exists', () => {
    expect(isDuplicateReminderError({ code: '23505' })).toBe(true)
    expect(isDuplicateReminderError({ code: '42501' })).toBe(false)
    expect(isDuplicateReminderError(null)).toBe(false)
  })
  it('builds the keyed auto-generated row the partial index covers', () => {
    const row = buildRenewalReminder('a', {
      id: 'l1', property_id: 'p', unit_id: 'u', end_date: '2027-01-31',
      unit: { unit_label: 'ZZ-TEST 1' }, lease_tenants: [],
    })
    expect(row).toMatchObject({ lease_id: 'l1', type: 'Lease renewal', source_label: 'Auto-generated: lease renewal' })
  })
})
