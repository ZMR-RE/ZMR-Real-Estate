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
}

export type FlagKind = 'high' | 'low'
export type FlagReason = 'possible_leak_or_excess' | 'occupancy_change' | 'drop' | 'thin_history' | 'partial_period'

export interface BillAnalysis {
  billId: string
  periodStart: string | null
  periodEnd: string
  usage: number | null
  cost: number | null
  occupancy: Occupancy
  usagePerOccupiedUnit: number | null
  usagePerPerson: number | null
  trailingAverage: number | null
  comparableBills: number
  ratioToAverage: number | null // usage / average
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

// start is exclusive (previous bill date); null start = first bill, point-in-time check on the end date.
export function occupancyOver(start: string | null, end: string, leases: LeaseOccupancy[]): Occupancy {
  const from = start ?? end
  const total = Math.max(days(from, end), 0)
  const byUnit = new Map<string, LeaseOccupancy[]>()
  for (const l of leases) {
    if (l.startDate <= end && (l.endDate === null || l.endDate >= from)) {
      byUnit.set(l.unitId, [...(byUnit.get(l.unitId) ?? []), l])
    }
  }
  const full: LeaseOccupancy[] = []
  let partialUnits = 0
  for (const ls of byUnit.values()) {
    const covered = total === 0 ? 1 : ls.reduce((n, l) => {
      const s = l.startDate > from ? l.startDate : from
      const e = l.endDate !== null && l.endDate < end ? l.endDate : end
      return n + Math.max(days(s, e), 0)
    }, 0)
    if (total === 0 || covered >= total) full.push(ls[0])
    else partialUnits += 1
  }
  const people = full.some((l) => l.occupants === null) ? null : full.reduce((n, l) => n + (l.occupants ?? 0), 0)
  return { fullUnits: full.length, partialUnits, people: full.length ? people : null, partial: partialUnits > 0 }
}

export function analyzeBills(bills: UtilityBill[], leases: LeaseOccupancy[]): BillAnalysis[] {
  const sorted = [...bills].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const out: BillAnalysis[] = []
  sorted.forEach((bill, i) => {
    const start = i > 0 ? sorted[i - 1].periodEnd : null
    const occ = occupancyOver(start, bill.periodEnd, leases)
    const withUsage = out.filter((p) => p.usage !== null)
    const same = withUsage.filter((p) => !p.occupancy.partial && !occ.partial && p.occupancy.fullUnits === occ.fullUnits)
    const avg = same.length ? same.reduce((s, p) => s + (p.usage as number), 0) / same.length : null
    const ratio = avg && bill.usage !== null ? bill.usage / avg : null

    let kind: FlagKind | null = null
    let reason: FlagReason | null = null
    let action: string | null = null
    if (bill.usage !== null) {
      if (occ.partial) {
        reason = 'partial_period'
        action = 'Some units were occupied for only part of this period, so it is not compared with full-period bills.'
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
        action = `Only ${same.length} earlier bill with the same occupancy to compare; confirm with the next bill.`
      } else if (withUsage.length > 0) {
        const all = withUsage.reduce((s, p) => s + (p.usage as number), 0) / withUsage.length
        if (all > 0 && bill.usage / all > 1 + HIGH_THRESHOLD) {
          kind = 'high'; reason = 'occupancy_change'
          action = 'Occupancy differs from earlier bills, so usage per occupied unit is the fair check; confirm with the next bill.'
        }
      }
    }
    out.push({
      billId: bill.id, periodStart: start, periodEnd: bill.periodEnd, usage: bill.usage, cost: bill.cost,
      occupancy: occ,
      usagePerOccupiedUnit: bill.usage !== null && occ.fullUnits > 0 && !occ.partial ? round2(bill.usage / occ.fullUnits) : null,
      usagePerPerson: bill.usage !== null && occ.people && !occ.partial ? round2(bill.usage / occ.people) : null,
      trailingAverage: avg === null ? null : round2(avg), comparableBills: same.length,
      ratioToAverage: ratio === null ? null : round2(ratio),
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
