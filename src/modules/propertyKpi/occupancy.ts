import type { Unit } from '../units/unitsQueries'
import { getLeaseStatus } from '../leases/leaseStatus'

// ZMRRE-136: the ONE definition of "occupied". A unit is occupied when it has
// a current lease today (non-archived, started, not ended; the same
// getLeaseStatus rule as the Monthly rent card and the unit card's current
// lease). The stored unit.status is a label, not the count. The property
// header, the KPI Occupancy snapshot and the unit cards all call this.
// ZMRRE-128's utilityUsageLogic.occupancyOver(null, today, leases) applies the
// same inclusive start/end rule; occupancy.test.ts asserts they agree.
export interface LeaseDates {
  unitId: string
  startDate: string
  endDate: string | null
}

export function isLeaseCurrent(lease: { startDate: string; endDate: string | null }, today?: string): boolean {
  return getLeaseStatus({ start_date: lease.startDate, end_date: lease.endDate }, today) === 'active'
}

export function unitHasCurrentLease(unitId: string, leases: LeaseDates[], today?: string): boolean {
  return leases.some((l) => l.unitId === unitId && isLeaseCurrent(l, today))
}

export type OccupancyBasis = 'lease' | 'status' | 'none'

const OCCUPIED_LABELS = ['occupied', 'rented']
const NOT_OCCUPIED_LABELS = ['vacant', 'vacant - ready', 'renovating', 'listed', 'off market', 'off-market']
const norm = (s: string) => s.trim().toLowerCase()
export const isOccupiedLabel = (status: string) => OCCUPIED_LABELS.includes(norm(status))

// ZMRRE-136 rule. 'lease': has a current lease. 'status': no lease rows at all
// (current, past or upcoming) and the stored status says occupied/rented, so it
// is counted from the label until leases are entered. Otherwise 'none' (lease
// history without a current lease is never occupied; blank status never is).
export function unitOccupancyBasis(
  unit: { id: string; status: string },
  leases: LeaseDates[],
  today?: string,
): OccupancyBasis {
  if (unitHasCurrentLease(unit.id, leases, today)) return 'lease'
  const hasAnyLease = leases.some((l) => l.unitId === unit.id)
  if (!hasAnyLease && isOccupiedLabel(unit.status)) return 'status'
  return 'none'
}

export interface OccupancyCounts {
  totalUnits: number
  rentedUnits: number // lease-based + status fallback
  fromStatusUnits: number // of rentedUnits, counted from status (no lease on file)
  byStatus: Record<string, number>
}

export function countOccupancy(
  units: Array<Pick<Unit, 'id' | 'status' | 'archived'>>,
  leases: LeaseDates[],
  today?: string,
): OccupancyCounts {
  const active = units.filter((u) => !u.archived)
  const byStatus: Record<string, number> = {}
  for (const unit of active) byStatus[unit.status] = (byStatus[unit.status] ?? 0) + 1
  const bases = active.map((u) => unitOccupancyBasis(u, leases, today))
  return {
    totalUnits: active.length,
    rentedUnits: bases.filter((b) => b !== 'none').length,
    fromStatusUnits: bases.filter((b) => b === 'status').length,
    byStatus,
  }
}

export interface UnitStatusNote {
  warning: string | null // real conflict
  info: string | null // never shown together with a warning
}

// Warning only on a real conflict between label and leases. Info (not a
// warning) when the label is missing from the account's live unit_status list
// (matched trimmed, case-insensitive) or the unit is counted from status.
export function unitStatusNote(
  status: string,
  basis: OccupancyBasis,
  hasAnyLease: boolean,
  listValues?: string[] | null,
): UnitStatusNote {
  const s = norm(status)
  let warning: string | null = null
  if (basis === 'lease' && NOT_OCCUPIED_LABELS.includes(s)) {
    warning = `This unit has a current lease, so it counts as occupied, but its status says "${status}".`
  } else if (basis === 'none' && hasAnyLease && OCCUPIED_LABELS.includes(s)) {
    warning = `Status says "${status}" but there is no current lease, so this unit does not count as occupied.`
  }
  if (warning) return { warning, info: null }
  if (basis === 'status') return { warning: null, info: 'Occupied (no lease on file, counted from status)' }
  if (s && listValues && listValues.length > 0 && !listValues.some((v) => norm(v) === s)) {
    return { warning: null, info: `Status "${status}" is not in the unit status list.` }
  }
  return { warning: null, info: null }
}

// Tenant(s) line text. A current lease with no tenant rows never reads as a bare dash.
export function tenantsLabel(tenants: Array<{ name: string }>): { text: string; missing: boolean } {
  const names = tenants.map((t) => t.name).filter(Boolean)
  return names.length > 0 ? { text: names.join(', '), missing: false } : { text: 'Not on file', missing: true }
}
