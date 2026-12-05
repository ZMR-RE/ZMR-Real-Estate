import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { countOccupancy, unitOccupancyBasis } from './occupancy'
import { OccupancySnapshotCard } from './OccupancySnapshotCard'
import { PropertyPhysicalFactsStats } from '../properties/PropertyPhysicalFactsStats'
import { UnitOccupancyNote } from '../units/UnitOccupancyNote'
import type { Property } from '../properties/propertiesQueries'

// ZMRRE-136 agreement test: header stat, KPI snapshot and unit cards rendered
// from ONE fixture; the occupied count is read off the markup.
const TODAY = new Date().toISOString().slice(0, 10)
const units = [
  { id: '1', status: 'occupied', archived: false }, // lowercase label + lease
  { id: '2', status: '', archived: false }, // blank + open-ended lease
  { id: '3', status: 'Rented', archived: false }, // lease history only (ended), label says Rented
  { id: '4', status: 'Vacant - Ready', archived: false }, // vacant label + open-ended lease
  { id: '5', status: 'Rented', archived: false }, // no lease rows at all: fallback
]
const leases = [
  { unitId: '1', startDate: '2020-01-01', endDate: '2099-01-01', occupants: null },
  { unitId: '2', startDate: '2020-01-01', endDate: null, occupants: null },
  { unitId: '3', startDate: '2019-01-01', endDate: '2020-01-01', occupants: null },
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
    renderToStaticMarkup(
      <UnitOccupancyNote status={x.status} basis={unitOccupancyBasis(x, leases, TODAY)} hasAnyLease={leases.some((l) => l.unitId === x.id)} listValues={null} />,
    ),
  )

  it('shows the same occupied count in header, KPI and unit cards', () => {
    expect(header).toContain('4 of 5')
    expect(kpi).toContain('4 of 5 units occupied')
    expect(kpi).toContain('1 counted from status because no lease is on file')
    expect(cards.filter((h) => h.includes('data-occupied="true"')).length).toBe(4)
    expect(kpi).toContain('Stored status: occupied')
  })
  it('warns only on real conflicts; fallback is info', () => {
    expect(cards[0]).not.toContain('role="status"')
    expect(cards[1]).not.toContain('role="status"')
    expect(cards[2]).toContain('no current lease') // history only + Rented
    expect(cards[3]).toContain('current lease, so it counts as occupied')
    expect(cards[4]).toContain('Occupied (no lease on file, counted from status)')
    expect(cards[4]).not.toContain('role="status"')
  })
})

import { occupancyRateText, storedStatusLabel } from './OccupancySnapshotCard'
import { readFileSync } from 'node:fs'

describe('ZMRRE-136 findings 13-15', () => {
  it('15: blank stored status reads Not set; rate line has no nested brackets', () => {
    expect(storedStatusLabel('')).toBe('Not set')
    expect(storedStatusLabel('Rented')).toBe('Rented')
    expect(occupancyRateText({ rentedUnits: 3, totalUnits: 3, fromStatusUnits: 0 })).toBe('3 of 3 units occupied, all with a current lease')
    const mixed = occupancyRateText({ rentedUnits: 4, totalUnits: 5, fromStatusUnits: 1 })
    expect(mixed).toContain('3 with a current lease and 1 counted from status')
    expect(mixed).not.toMatch(/[()]/)
    const kpi = renderToStaticMarkup(
      <OccupancySnapshotCard loading={false} error={null} snapshot={{ totalUnits: 1, rentedUnits: 0, fromStatusUnits: 0, occupancyRate: 0, byStatus: { '': 1 } }} />,
    )
    expect(kpi).toContain('Stored status: Not set')
  })
  it('13 and 14: unit card keeps the Archived badge and renders no note while leases load', () => {
    const src = readFileSync(new URL('../units/UnitCard.tsx', import.meta.url), 'utf8')
    expect(src).toMatch(/unit\.archived && <span className="status-badge status-badge-neutral">Archived<\/span>/)
    expect(src).toMatch(/!unit\.archived && !leasesLoading && \(\s*<UnitOccupancyNote/)
  })
})
