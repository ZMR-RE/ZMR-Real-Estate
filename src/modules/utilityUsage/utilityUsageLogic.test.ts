import { describe, expect, it } from 'vitest'
import { analyzeBills, attributionNote, occupancyOn, type LeaseOccupancy } from './utilityUsageLogic'

// Fictional fixture shaped like the ZMRRE-128 water series. Occupancy dates are illustrative.
const leases: LeaseOccupancy[] = [
  { unitId: 'u1', startDate: '2026-09-01', endDate: null, occupants: 2 },
  { unitId: 'u2', startDate: '2026-09-01', endDate: null, occupants: 1 },
  { unitId: 'u3', startDate: '2026-09-01', endDate: null, occupants: 2 },
]
const bills = [
  ['2025-09-19', 4], ['2025-11-20', 6], ['2026-01-23', 5], ['2026-03-20', 7],
  ['2026-05-20', 5], ['2026-07-21', 3], ['2026-09-22', 5], ['2026-11-19', 17],
].map(([d, u], i) => ({ id: `b${i}`, periodEnd: d as string, usage: u as number, cost: null }))

describe('utilityUsageLogic', () => {
  it('counts occupancy from leases by bill date', () => {
    expect(occupancyOn('2026-11-19', leases)).toEqual({ occupiedUnits: 3, people: 5 })
    expect(occupancyOn('2026-07-21', leases)).toEqual({ occupiedUnits: 0, people: 0 })
  })
  it('returns null people when a lease has unknown occupants', () => {
    expect(occupancyOn('2026-11-19', [{ ...leases[0], occupants: null }]).people).toBeNull()
  })
  it('flags Nov 2026 as occupancy change when 3-unit history is absent', () => {
    const r = analyzeBills(bills, leases)
    const nov = r[r.length - 1]
    expect(nov.flagged).toBe(true)
    expect(nov.reason).toBe('occupancy_change')
    expect(nov.usagePerOccupiedUnit).toBe(5.67)
    expect(nov.usagePerPerson).toBe(3.4)
  })
  it('flags possible leak when same-occupancy history exists', () => {
    const l: LeaseOccupancy[] = [{ unitId: 'u1', startDate: '2020-01-01', endDate: null, occupants: 2 }]
    const r = analyzeBills(bills, l)
    expect(r[r.length - 1].reason).toBe('possible_leak_or_excess')
    expect(r[1].flagged).toBe(false)
  })
  it('keeps unknown usage unknown, never zero', () => {
    const r = analyzeBills([{ id: 'x', periodEnd: '2026-01-01', usage: null, cost: 5 }], leases)
    expect(r[0].usage).toBeNull()
    expect(r[0].flagged).toBe(false)
  })
  it('states shared-meter limits', () => {
    expect(attributionNote('building')).toMatch(/cannot be pinned/)
    expect(attributionNote('shared', ['Unit 1', 'basement'])).toMatch(/Unit 1 \+ basement/)
  })
})
