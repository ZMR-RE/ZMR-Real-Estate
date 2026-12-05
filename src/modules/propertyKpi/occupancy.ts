import type { Unit } from '../units/unitsQueries'

// ZMRRE-136 — the ONE definition of "what counts as occupied". The
// property header stat (PropertyPhysicalFactsStats), the KPI Occupancy
// Snapshot card and every unit card read it from here; none of them may
// compare unit.status strings on their own.
//
// A unit is occupied when its stored status is the unit_status pick-list
// value 'Rented' (supabase/migrations/20260911130000_units.sql). Any other
// value, including free-text such as 'Occupied', is NOT counted and is
// surfaced by unitStatusIssue() instead of being silently treated as vacant.
export const OCCUPIED_UNIT_STATUS = 'Rented'

export const KNOWN_UNIT_STATUSES = ['Rented', 'Vacant - Ready', 'Renovating', 'Listed'] as const

export function isUnitOccupied(unit: Pick<Unit, 'status' | 'archived'>): boolean {
  return !unit.archived && unit.status === OCCUPIED_UNIT_STATUS
}

export interface OccupancyCounts {
  totalUnits: number
  rentedUnits: number
  byStatus: Record<string, number>
}

export function countOccupancy(units: Array<Pick<Unit, 'status' | 'archived'>>): OccupancyCounts {
  const active = units.filter((u) => !u.archived)
  const byStatus: Record<string, number> = {}
  for (const unit of active) byStatus[unit.status] = (byStatus[unit.status] ?? 0) + 1
  return {
    totalUnits: active.length,
    rentedUnits: active.filter(isUnitOccupied).length,
    byStatus,
  }
}

// Why a unit card and the header could disagree: null when consistent.
// `hasCurrentLease` is whether the unit has a non-archived active lease.
export function unitStatusIssue(status: string, hasCurrentLease: boolean): string | null {
  if (status && !(KNOWN_UNIT_STATUSES as readonly string[]).includes(status)) {
    return `Status "${status}" is not a unit status option, so this unit is not counted as occupied.`
  }
  if (hasCurrentLease && status !== OCCUPIED_UNIT_STATUS) {
    return `This unit has a current lease but its status is "${status || 'Not set'}", so it is not counted as occupied.`
  }
  if (!hasCurrentLease && status === OCCUPIED_UNIT_STATUS) {
    return 'Status is Rented but there is no current lease.'
  }
  return null
}

// Tenant(s) line text. A current lease with no tenant rows must never read
// as a bare dash next to "occupied": say it is missing.
export function tenantsLabel(tenants: Array<{ name: string }>): { text: string; missing: boolean } {
  const names = tenants.map((t) => t.name).filter(Boolean)
  return names.length > 0 ? { text: names.join(', '), missing: false } : { text: 'Not on file', missing: true }
}
