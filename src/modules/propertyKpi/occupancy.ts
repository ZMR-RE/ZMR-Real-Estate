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

export interface OccupancyCounts {
  totalUnits: number
  rentedUnits: number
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
  return {
    totalUnits: active.length,
    rentedUnits: active.filter((u) => unitHasCurrentLease(u.id, leases, today)).length,
    byStatus,
  }
}

const OCCUPIED_LABELS = ['occupied', 'rented']
const NOT_OCCUPIED_LABELS = ['vacant', 'vacant - ready', 'renovating', 'listed', 'off market', 'off-market']

// Warn on a real conflict between the stored label and the lease, or when the
// label is not in the account's live unit_status pick list (the same source the
// Unit edit form uses; pass its values, or null/empty while loading or unset,
// which skips that check). Blank is never a conflict. Case-insensitive.
export function unitStatusIssue(status: string, hasCurrentLease: boolean, listValues?: string[] | null): string | null {
  const s = status.trim().toLowerCase()
  if (hasCurrentLease && NOT_OCCUPIED_LABELS.includes(s)) {
    return `This unit has a current lease, so it counts as occupied, but its status says "${status}".`
  }
  if (!hasCurrentLease && OCCUPIED_LABELS.includes(s)) {
    return `Status says "${status}" but there is no current lease, so this unit does not count as occupied.`
  }
  if (s && listValues && listValues.length > 0 && !listValues.some((v) => v.trim().toLowerCase() === s)) {
    return `Status "${status}" is not in the unit status list.`
  }
  return null
}

// Tenant(s) line text. A current lease with no tenant rows never reads as a bare dash.
export function tenantsLabel(tenants: Array<{ name: string }>): { text: string; missing: boolean } {
  const names = tenants.map((t) => t.name).filter(Boolean)
  return names.length > 0 ? { text: names.join(', '), missing: false } : { text: 'Not on file', missing: true }
}
