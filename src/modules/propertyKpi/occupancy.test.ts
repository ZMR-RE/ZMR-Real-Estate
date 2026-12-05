import { describe, expect, it } from 'vitest'
import { countOccupancy, isUnitOccupied, tenantsLabel, unitStatusIssue } from './occupancy'

const u = (status: string, archived = false) => ({ status, archived })

describe('occupancy single source (ZMRRE-136)', () => {
  it('header, KPI and unit cards agree for the same units', () => {
    const units = [u('Rented'), u('Rented'), u('Vacant - Ready'), u('Rented', true)]
    const counts = countOccupancy(units)
    expect(counts.totalUnits).toBe(3)
    expect(counts.rentedUnits).toBe(2)
    expect(units.filter((x) => !x.archived && isUnitOccupied(x)).length).toBe(counts.rentedUnits)
  })
  it('a free-text "Occupied" status is not counted and is flagged on the card', () => {
    expect(countOccupancy([u('Occupied'), u('Occupied'), u('Occupied')]).rentedUnits).toBe(0)
    expect(unitStatusIssue('Occupied', true)).toMatch(/not a unit status option/)
  })
  it('flags status/lease mismatches both ways, none when consistent', () => {
    expect(unitStatusIssue('Vacant - Ready', true)).toMatch(/current lease/)
    expect(unitStatusIssue('Rented', false)).toMatch(/no current lease/)
    expect(unitStatusIssue('Rented', true)).toBeNull()
    expect(unitStatusIssue('Listed', false)).toBeNull()
  })
  it('a lease with no tenant rows never shows a bare dash', () => {
    expect(tenantsLabel([])).toEqual({ text: 'Not on file', missing: true })
    expect(tenantsLabel([{ name: 'A' }, { name: 'B' }])).toEqual({ text: 'A, B', missing: false })
  })
})
