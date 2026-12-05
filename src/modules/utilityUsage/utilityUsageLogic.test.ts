import { describe, expect, it } from 'vitest'
import { analyzeBills, attributionNote, occupancyOver, type LeaseOccupancy } from './utilityUsageLogic'

// Fictional move-in dates; people counts unknown (null) like the real data today.
const moveIn = (unit: string, d: string): LeaseOccupancy => ({ unitId: unit, startDate: d, endDate: null, occupants: null })
const series = [['2025-09-19', 4], ['2025-11-20', 6], ['2026-01-23', 5], ['2026-03-20', 7], ['2026-05-20', 5], ['2026-07-21', 3], ['2026-09-22', 5], ['2026-11-19', 17]]
  .map(([d, u], i) => ({ id: `b${i}`, periodEnd: d as string, usage: u as number, cost: null }))
const leases = [moveIn('u1', '2026-09-01'), moveIn('u2', '2026-09-01'), moveIn('u3', '2026-09-01')]

describe('period occupancy', () => {
  it('counts a unit as full only if occupied the whole period', () => {
    expect(occupancyOver('2026-09-22', '2026-11-19', leases)).toMatchObject({ fullUnits: 3, partialUnits: 0, partial: false })
  })
  it('Sep 22 bill (Jul 21 to Sep 22) is partial, not 3 of 3', () => {
    expect(occupancyOver('2026-07-21', '2026-09-22', leases)).toMatchObject({ fullUnits: 0, partialUnits: 3, partial: true })
  })
  it('unknown people stays null', () => {
    expect(occupancyOver('2026-09-22', '2026-11-19', leases).people).toBeNull()
  })
})

describe('analyzeBills', () => {
  const r = analyzeBills(series, leases)
  it('Sep 22 is partial and not comparable', () => {
    expect(r[6].reason).toBe('partial_period')
    expect(r[6].usagePerOccupiedUnit).toBeNull()
  })
  it('Nov 19 is an occupancy change, 5.67 per unit, per person unknown', () => {
    const n = r[7]
    expect(n.reason).toBe('occupancy_change')
    expect(n.usagePerOccupiedUnit).toBe(5.67)
    expect(n.usagePerPerson).toBeNull()
  })
  it('Sep 22 does not count as same occupancy for a later 3-unit bill', () => {
    const jan = analyzeBills([...series, { id: 'j', periodEnd: '2027-01-20', usage: 17, cost: null }], leases)[8]
    expect(jan.comparableBills).toBe(1) // only Nov 19
    expect(jan.reason).toBe('thin_history')
    expect(jan.flagged).toBe(false)
  })
  it('does not call it an occupancy change when occupancy is the same', () => {
    const l = [moveIn('u1', '2020-01-01')]
    const x = analyzeBills([{ id: 'a', periodEnd: '2026-01-01', usage: 5, cost: null }, { id: 'b', periodEnd: '2026-03-01', usage: 5, cost: null }, { id: 'c', periodEnd: '2026-05-01', usage: 20, cost: null }], l)
    expect(x[2].reason).not.toBe('occupancy_change')
  })
  it('flags possible leak with 2+ same-occupancy bills and a drop', () => {
    const l = [moveIn('u1', '2020-01-01')]
    const mk = (u: number[]) => u.map((v, i) => ({ id: `${i}`, periodEnd: `2026-0${i + 1}-01`, usage: v, cost: null }))
    expect(analyzeBills(mk([5, 5, 5, 20]), l)[3]).toMatchObject({ kind: 'high', reason: 'possible_leak_or_excess' })
    expect(analyzeBills(mk([6, 6, 6, 3]), l)[3]).toMatchObject({ kind: 'low', reason: 'drop' })
  })
  it('keeps unknown usage unknown', () => {
    const x = analyzeBills([{ id: 'x', periodEnd: '2026-01-01', usage: null, cost: 5 }], leases)
    expect(x[0].usage).toBeNull(); expect(x[0].flagged).toBe(false)
  })
  it('states shared-meter limits', () => {
    expect(attributionNote('shared', ['Unit 1', 'basement'])).toMatch(/Unit 1 \+ basement/)
  })
})
