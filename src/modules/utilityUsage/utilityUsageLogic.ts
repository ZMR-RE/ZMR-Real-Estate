// Utility usage vs occupancy (ZMRRE-128). Pure logic only: no Supabase, no UI.
// Occupancy is measured over the billing period (previous bill date, this bill date],
// not on the bill date. Unknown stays null, never 0.

export type MeterScope = 'building' | 'shared' | 'unit'

export interface UtilityBill {
  id: string
  periodEnd: string // ISO date of the bill
  usage: number | null
  cost: number | null
}

export interface LeaseOccupancy {
  unitId: string
  startDate: string
  endDate: string | null
  occupants: number | null
}

export interface Occupancy {
  fullUnits: number // occupied the whole period
  partialUnits: number // occupied only part of the period
  people: number | null // null if any full-period lease has unknown occupants
  partial: boolean // true = not comparable with a full-period bill
  unknown: boolean // occupancy not recorded for this period: no units claimed, never compared
}

export type FlagKind = 'high' | 'low'
export type FlagReason =
  | 'possible_leak_or_excess' | 'occupancy_change' | 'drop' | 'thin_history' | 'partial_period' | 'occupancy_unknown' | 'vacant' | 'earlier_unconfirmed' | 'drop_occupancy_change' | 'drop_unconfirmed'

export interface BillAnalysis {
  billId: string
  periodStart: string | null
  periodEnd: string
  usage: number | null
  cost: number | null
  occupancy: Occupancy
  usagePerOccupiedUnit: number | null
  usagePerPerson: number | null
  trailingAverage: number | null // same-occupancy bills only
  overallAverage: number | null // all earlier bills with a usage reading
  comparableBills: number
  ratioToAverage: number | null // usage / same-occupancy average
  ratioToOverall: number | null // usage / overallAverage
  flagged: boolean
  kind: FlagKind | null
  reason: FlagReason | null
  action: string | null
}

export const HIGH_THRESHOLD = 0.5 // more than 50% above average
export const LOW_THRESHOLD = 2 / 3 // at or below two-thirds of average (R-059)
export const MIN_COMPARABLE_BILLS = 2

const DAY = 86400000
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
const round2 = (n: number) => Math.round(n * 100) / 100

const addDay = (iso: string) => new Date(Date.parse(iso) + DAY).toISOString().slice(0, 10)

// Period = (start, end]: start is the previous bill date (exclusive), end is this bill date (inclusive).
// Lease dates are inclusive on both ends (an end date is the last day lived in). null start = first
// bill, a point-in-time check on the end date. knownFrom = first date occupancy was recorded; a period
// starting before it is unknown (null in, null out), never 0 units.
export function occupancyOver(start: string | null, end: string, leases: LeaseOccupancy[], knownFrom: string | null | undefined = undefined): Occupancy {
  // undefined = skip the check (direct calls); null = occupancy never recorded = unknown, never vacant.
  if (knownFrom !== undefined && (knownFrom === null || (start === null ? end : addDay(start)) < knownFrom)) {
    return { fullUnits: 0, partialUnits: 0, people: null, partial: false, unknown: true }
  }
  const first = start === null ? end : addDay(start)
  const total = start === null ? 1 : days(first, end) + 1
  const byUnit = new Map<string, LeaseOccupancy[]>()
  for (const l of leases) {
    if (l.startDate <= end && (l.endDate === null || l.endDate >= first)) {
      byUnit.set(l.unitId, [...(byUnit.get(l.unitId) ?? []), l])
    }
  }
  const full: LeaseOccupancy[] = []
  let partialUnits = 0
  for (const ls of byUnit.values()) {
    const covered = ls.reduce((n, l) => {
      const s = l.startDate > first ? l.startDate : first
      const e = l.endDate !== null && l.endDate < end ? l.endDate : end
      return n + Math.max(days(s, e) + 1, 0)
    }, 0)
    if (covered >= total) full.push(ls[0])
    else partialUnits += 1
  }
  const people = full.some((l) => l.occupants === null) ? null : full.reduce((n, l) => n + (l.occupants ?? 0), 0)
  return { fullUnits: full.length, partialUnits, people: full.length ? people : null, partial: partialUnits > 0, unknown: false }
}

export function analyzeBills(bills: UtilityBill[], leases: LeaseOccupancy[], knownFrom: string | null): BillAnalysis[] {
  const sorted = [...bills].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const out: BillAnalysis[] = []
  sorted.forEach((bill, i) => {
    const start = i > 0 ? sorted[i - 1].periodEnd : null
    const occ = occupancyOver(start, bill.periodEnd, leases, knownFrom)
    const comparable = !occ.partial && !occ.unknown && occ.fullUnits > 0
    const withUsage = out.filter((p) => p.usage !== null)
    const same = comparable
      ? withUsage.filter((p) => !p.occupancy.partial && !p.occupancy.unknown && p.occupancy.fullUnits === occ.fullUnits)
      : []
    const avg = same.length ? same.reduce((s, p) => s + (p.usage as number), 0) / same.length : null
    const overall = withUsage.length ? withUsage.reduce((s, p) => s + (p.usage as number), 0) / withUsage.length : null
    const ratio = avg && bill.usage !== null ? bill.usage / avg : null
    const ratioAll = overall && bill.usage !== null ? bill.usage / overall : null

    let kind: FlagKind | null = null
    let reason: FlagReason | null = null
    let action: string | null = null
    if (bill.usage !== null) {
      if (occ.unknown) {
        reason = 'occupancy_unknown'
        action = 'Occupancy for this period is not recorded, so this bill is not compared.'
      } else if (occ.partial) {
        reason = 'partial_period'
        action = 'Some units were occupied for only part of this period, so it is not compared with full-period bills.'
      } else if (occ.fullUnits === 0) {
        reason = 'vacant'
        action = 'No unit was occupied for this period; usage is shown but not compared.'
      } else if (ratio !== null && same.length >= MIN_COMPARABLE_BILLS) {
        if (ratio > 1 + HIGH_THRESHOLD) {
          kind = 'high'; reason = 'possible_leak_or_excess'
          action = 'Occupancy matches earlier bills but usage is well above average: check for a leak or heavy use; confirm with the next bill.'
        } else if (ratio <= LOW_THRESHOLD) {
          kind = 'low'; reason = 'drop'
          action = 'Usage dropped sharply with the same occupancy: check for a vacancy, a misread or estimated bill.'
        }
      } else if (ratio !== null) {
        reason = 'thin_history'
        action = 'One more bill with the same occupancy is needed before we can call a leak.'
      } else if (ratioAll !== null && (ratioAll > 1 + HIGH_THRESHOLD || ratioAll <= LOW_THRESHOLD)) {
        const high = ratioAll > 1 + HIGH_THRESHOLD
        kind = high ? 'high' : 'low'
        const earlierKnown = out.some((p) => p.usage !== null && !p.occupancy.unknown && !p.occupancy.partial)
        if (earlierKnown) {
          reason = high ? 'occupancy_change' : 'drop_occupancy_change'
          action = high
            ? 'Occupancy differs from earlier bills, so usage per occupied unit is the fair check; confirm with the next bill.'
            : 'Usage dropped sharply but occupancy differs from earlier bills, so usage per occupied unit is the fair check; confirm with the next bill.'
        } else {
          reason = high ? 'earlier_unconfirmed' : 'drop_unconfirmed'
          action = high
            ? 'Earlier bills have no confirmed occupancy to compare with, so this is not called a leak yet; check the next bill.'
            : 'Earlier bills have no confirmed occupancy to compare with, so this drop is not explained yet; check the next bill.'
        }
      }
    }
    out.push({
      billId: bill.id, periodStart: start, periodEnd: bill.periodEnd, usage: bill.usage, cost: bill.cost,
      occupancy: occ,
      usagePerOccupiedUnit: bill.usage !== null && comparable ? round2(bill.usage / occ.fullUnits) : null,
      usagePerPerson: bill.usage !== null && comparable && occ.people ? round2(bill.usage / occ.people) : null,
      trailingAverage: avg === null ? null : round2(avg), overallAverage: overall === null ? null : round2(overall),
      comparableBills: same.length,
      ratioToAverage: ratio === null ? null : round2(ratio), ratioToOverall: ratioAll === null ? null : round2(ratioAll),
      flagged: kind !== null, kind, reason, action,
    })
  })
  return out
}

export function attributionNote(scope: MeterScope, sharedUnits: string[] = []): string {
  if (scope === 'building') return 'One meter for the whole building: usage cannot be pinned on one tenant.'
  if (scope === 'shared') return `Shared meter (${sharedUnits.join(' + ') || 'units not recorded'}): usage cannot be pinned on one tenant.`
  return 'Single-unit meter: usage reflects that unit only.'
}

// The headline flag shows only when the newest bill is flagged; older flags stay marked on their rows.
export function latestFlag(rows: BillAnalysis[]): BillAnalysis | null {
  const last = rows[rows.length - 1]
  return last && last.flagged ? last : null
}

export const USAGE_UNITS = ['thousand gallons', 'therms', 'kWh'] as const

// One fixed usage unit per utility type. Unknown types return null: the form then offers the fixed list.
export function usageUnitFor(utilityType: string): (typeof USAGE_UNITS)[number] | null {
  const t = utilityType.toLowerCase()
  if (t.includes('water') || t.includes('sewer')) return 'thousand gallons'
  if (t.includes('gas')) return 'therms'
  if (t.includes('electric')) return 'kWh'
  return null
}

// Which meters a unit card shows: a building meter on every unit; a shared meter only on the units it names.
// Unknown scope (null) or a one-unit meter is not shown here, so nothing is claimed that was not recorded.
export function meterAppliesToUnit(r: { meter_scope: MeterScope | null; shared_unit_ids: string[] | null }, unitId: string): boolean {
  if (r.meter_scope === 'building') return true
  if (r.meter_scope === 'shared') return (r.shared_unit_ids ?? []).includes(unitId)
  return false
}

// One label rule for a bill's document everywhere (picker, table link): label, else category, else a plain name.
export function docDisplayName(d: { label: string | null; category: string | null }): string {
  return d.label?.trim() || d.category?.trim() || 'Untitled document'
}

// Which document reads a usage panel needs. View mode reads only the documents its own bills point to (none
// when no bill has one); the property's full document list is read only when Edit opens, for the picker.
export function docLoadPlan(editing: boolean, bills: { source_document_id: string | null }[]): { mode: 'none' | 'ids' | 'all'; ids: string[] } {
  if (editing) return { mode: 'all', ids: [] }
  const ids = [...new Set(bills.map((b) => b.source_document_id).filter((x): x is string => !!x))]
  return ids.length ? { mode: 'ids', ids } : { mode: 'none', ids: [] }
}
