import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { countOccupancy, unitHasCurrentLease } from './occupancy'
import { OccupancySnapshotCard } from './OccupancySnapshotCard'
import { PropertyPhysicalFactsStats } from '../properties/PropertyPhysicalFactsStats'
import { UnitOccupancyNote } from '../units/UnitOccupancyNote'
import type { Property } from '../properties/propertiesQueries'

// ZMRRE-136 agreement test: header stat, KPI snapshot and unit cards are
// rendered from ONE fixture and the occupied count is read off the markup.
const TODAY = new Date().toISOString().slice(0, 10)
const units = [
  { id: '1', status: 'occupied', archived: false }, // lowercase label + lease
  { id: '2', status: '', archived: false }, // blank + open-ended lease
  { id: '3', status: 'Rented', archived: false }, // label but no lease
  { id: '4', status: 'Vacant - Ready', archived: false }, // vacant label + open-ended lease
]
const leases = [
  { unitId: '1', startDate: '2020-01-01', endDate: '2099-01-01', occupants: null },
  { unitId: '2', startDate: '2020-01-01', endDate: null, occupants: null },
  { unitId: '4', startDate: '2020-01-01', endDate: null, occupants: null },
]

describe('rendered occupancy agreement (ZMRRE-136)', () => {
  const c = countOccupancy(units, leases, TODAY)
  const header = renderToStaticMarkup(
    <PropertyPhysicalFactsStats property={{ year_built: null, square_footage: null } as unknown as Property} unitStats={{ totalUnits: c.totalUnits, rentedUnits: c.rentedUnits }} monthlyRent={null} />,
  )
  const kpi = renderToStaticMarkup(
    <OccupancySnapshotCard loading={false} error={null} snapshot={{ ...c, occupancyRate: c.rentedUnits / c.totalUnits }} />,
  )
  const cards = units.map((x) =>
    renderToStaticMarkup(<UnitOccupancyNote status={x.status} hasCurrentLease={unitHasCurrentLease(x.id, leases, TODAY)} listValues={null} />),
  )

  it('shows the same occupied count in header, KPI and unit cards', () => {
    expect(header).toContain('3 of 4')
    expect(kpi).toContain('3 of 4 units with a current lease')
    expect(cards.filter((h) => h.includes('data-occupied="true"')).length).toBe(3)
    expect(kpi).toContain('Stored status: occupied')
  })
  it('warns only on the real conflicts', () => {
    expect(cards[0]).not.toContain('role="status"') // lowercase occupied + lease
    expect(cards[1]).not.toContain('role="status"') // blank + lease
    expect(cards[2]).toContain('no current lease') // Rented, no lease
    expect(cards[3]).toContain('current lease, so it counts as occupied') // vacant + open-ended lease
  })
})
