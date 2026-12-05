import { describe, expect, it } from 'vitest'
import { countOccupancy, tenantsLabel, unitOccupancyBasis, unitStatusNote } from './occupancy'
import { occupancyOver } from '../utilityUsage/utilityUsageLogic'

const TODAY = '2026-12-05'
const u = (id: string, status: string, archived = false) => ({ id, status, archived })
const lease = (unitId: string, startDate: string, endDate: string | null) => ({ unitId, startDate, endDate, occupants: null })

describe('occupancy rule (ZMRRE-136)', () => {
  it('current lease = occupied whatever the label; lowercase occupied counts', () => {
    const units = [u('a', 'occupied'), u('b', 'Vacant - Ready'), u('c', '')]
    const leases = [lease('a', '2026-01-01', null), lease('b', '2025-01-01', null), lease('c', '2026-01-01', '2027-01-01')]
    const c = countOccupancy(units, leases, TODAY)
    expect(c.rentedUnits).toBe(3)
    expect(c.fromStatusUnits).toBe(0)
  })
  it('no lease rows at all + occupied/rented status counts from status (fallback)', () => {
    const c = countOccupancy([u('f', 'Rented'), u('g', 'occupied')], [], TODAY)
    expect(c).toMatchObject({ rentedUnits: 2, fromStatusUnits: 2 })
    expect(unitOccupancyBasis({ id: 'f', status: 'Rented' }, [], TODAY)).toBe('status')
  })
  it('lease history but no current lease does not count, and warns if status says occupied', () => {
    const leases = [lease('h', '2024-01-01', '2025-01-01')]
    expect(unitOccupancyBasis({ id: 'h', status: 'Rented' }, leases, TODAY)).toBe('none')
    expect(countOccupancy([u('h', 'Rented')], leases, TODAY).rentedUnits).toBe(0)
    expect(unitStatusNote('Rented', 'none', true).warning).toMatch(/no current lease/)
    // an upcoming lease is lease history too
    expect(unitOccupancyBasis({ id: 'h', status: 'Rented' }, [lease('h', '2027-01-01', null)], TODAY)).toBe('none')
  })
  it('blank status with no lease does not count; non-occupied labels do not count', () => {
    expect(countOccupancy([u('x', ''), u('y', 'Listed')], [], TODAY).rentedUnits).toBe(0)
  })
  it('fallback unit is info, not a warning', () => {
    expect(unitStatusNote('Rented', 'status', false)).toEqual({ warning: null, info: expect.stringMatching(/counted from status/) })
  })
  it('ZMRRE-128 per-unit math stays lease-only: a fallback unit is not confirmed there', () => {
    const leases: ReturnType<typeof lease>[] = []
    expect(occupancyOver(null, TODAY, leases).fullUnits).toBe(0) // while header counts it from status
    expect(countOccupancy([u('f', 'Rented')], leases, TODAY).rentedUnits).toBe(1)
  })
  it('agreement on lease-only units with the 128 math; end date inclusive', () => {
    const leases = [lease('a', '2026-01-01', null), lease('b', '2026-01-01', TODAY), lease('c', '2026-01-01', '2026-12-04')]
    const units = [u('a', 'x'), u('b', 'x'), u('c', 'x')]
    expect(occupancyOver(null, TODAY, leases).fullUnits).toBe(countOccupancy(units, leases, TODAY).rentedUnits)
  })
  it('conflict warnings: vacant label + current lease; blank + lease is fine; open-ended vacant warns', () => {
    expect(unitStatusNote('Vacant - Ready', 'lease', true).warning).toMatch(/current lease/)
    expect(unitStatusNote('occupied', 'lease', true)).toEqual({ warning: null, info: null })
    expect(unitStatusNote('', 'lease', true)).toEqual({ warning: null, info: null })
  })
  it('pick-list match is trimmed and case-insensitive; true miss is info only, never over a warning', () => {
    expect(unitStatusNote(' Occupied ', 'lease', true, ['occupied', 'Listed'])).toEqual({ warning: null, info: null })
    expect(unitStatusNote('Mystery', 'none', false, ['Rented']).info).toMatch(/not in the unit status list/)
    expect(unitStatusNote('Mystery', 'none', false, ['Rented']).warning).toBeNull()
    const both = unitStatusNote('Vacant', 'lease', true, ['Rented'])
    expect(both.warning).not.toBeNull()
    expect(both.info).toBeNull()
    expect(unitStatusNote('Mystery', 'none', false, [])).toEqual({ warning: null, info: null })
    expect(unitStatusNote('Mystery', 'none', false, null)).toEqual({ warning: null, info: null })
  })
  it('a lease with no tenant rows never shows a bare dash', () => {
    expect(tenantsLabel([])).toEqual({ text: 'Not on file', missing: true })
    expect(tenantsLabel([{ name: 'A' }, { name: 'B' }])).toEqual({ text: 'A, B', missing: false })
  })
})
