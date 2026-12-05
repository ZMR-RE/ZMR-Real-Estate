import { describe, expect, it } from 'vitest'
import { countOccupancy, tenantsLabel, unitHasCurrentLease, unitStatusIssue } from './occupancy'
import { occupancyOver } from '../utilityUsage/utilityUsageLogic'

const TODAY = '2026-12-05'
const u = (id: string, status: string, archived = false) => ({ id, status, archived })
const lease = (unitId: string, startDate: string, endDate: string | null) => ({ unitId, startDate, endDate, occupants: null })

describe('occupancy single source (ZMRRE-136)', () => {
  const units = [u('a', 'occupied'), u('b', 'Rented'), u('c', 'Vacant - Ready'), u('d', 'Rented', true), u('e', 'Listed')]
  const leases = [lease('a', '2026-01-01', null), lease('b', '2026-06-01', '2027-05-31'), lease('c', '2026-02-01', '2026-11-30'), lease('e', '2027-01-01', null)]

  it('lowercase "occupied" with a lease counts; no lease is not occupied whatever the status', () => {
    const c = countOccupancy(units, leases, TODAY)
    expect(c.totalUnits).toBe(4)
    expect(c.rentedUnits).toBe(2) // a, b. c ended, e upcoming, d archived
    expect(unitHasCurrentLease('b', [], TODAY)).toBe(false)
  })
  it('header, KPI, unit cards and the 128 per-unit math agree', () => {
    const c = countOccupancy(units, leases, TODAY) // header + KPI share this
    const cards = units.filter((x) => !x.archived && unitHasCurrentLease(x.id, leases, TODAY)).length // unit cards
    const utility = occupancyOver(null, TODAY, leases).fullUnits // ZMRRE-128 math, point in time
    expect(cards).toBe(c.rentedUnits)
    expect(utility).toBe(c.rentedUnits)
  })
  it('archived leases are excluded by the caller query; end date is inclusive', () => {
    expect(unitHasCurrentLease('x', [lease('x', '2026-01-01', TODAY)], TODAY)).toBe(true)
    expect(unitHasCurrentLease('x', [lease('x', '2026-01-01', '2026-12-04')], TODAY)).toBe(false)
  })
  it('warns only on a real conflict', () => {
    expect(unitStatusIssue('occupied', true)).toBeNull()
    expect(unitStatusIssue('Rented', true)).toBeNull()
    expect(unitStatusIssue('', true)).toBeNull()
    expect(unitStatusIssue('Vacant - Ready', false)).toBeNull()
    expect(unitStatusIssue('Vacant - Ready', true)).toMatch(/current lease/)
    expect(unitStatusIssue('Listed', true)).not.toBeNull()
    expect(unitStatusIssue('OCCUPIED', false)).toMatch(/no current lease/)
    expect(unitStatusIssue('Rented', false)).not.toBeNull()
  })
  it('a lease with no tenant rows never shows a bare dash', () => {
    expect(tenantsLabel([])).toEqual({ text: 'Not on file', missing: true })
    expect(tenantsLabel([{ name: 'A' }, { name: 'B' }])).toEqual({ text: 'A, B', missing: false })
  })

  it('open-ended lease is occupied; stored vacant shows the conflict', () => {
    const open = [lease('o', '2025-01-01', null)]
    expect(countOccupancy([u('o', 'Vacant - Ready')], open, TODAY).rentedUnits).toBe(1)
    expect(unitStatusIssue('Vacant - Ready', true)).toMatch(/current lease/)
  })
  it('blank status with a current lease is occupied with no warning', () => {
    expect(countOccupancy([u('b', '')], [lease('b', '2026-01-01', null)], TODAY).rentedUnits).toBe(1)
    expect(unitStatusIssue('', true, ['Rented', 'Listed'])).toBeNull()
  })
  it('a status not in the live pick list warns; empty or unloaded list skips the check', () => {
    expect(unitStatusIssue('Mystery', false, ['Rented', 'Listed'])).toMatch(/not in the unit status list/)
    expect(unitStatusIssue('rented', true, ['Rented'])).toBeNull()
    expect(unitStatusIssue('Mystery', false, [])).toBeNull()
    expect(unitStatusIssue('Mystery', false, null)).toBeNull()
  })
})
