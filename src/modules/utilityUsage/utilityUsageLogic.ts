// Utility usage vs occupancy (ZMRRE-128). Pure logic only: no Supabase, no UI.
// Inputs come from utility bills (usage + cost per bill) and leases (occupancy).
// Never infers a tenant from a shared meter: attribution comes from the meter scope.

export type MeterScope =
  | 'building' // one meter for the whole building: cannot be pinned on one tenant
  | 'shared' // shared by a named subset of units (e.g. Unit 1 + basement)
  | 'unit' // one unit only

export interface UtilityBill {
  id: string
  periodEnd: string // ISO date of the bill
  usage: number | null // in the bill's own unit (e.g. thousand gallons); null = unknown
  cost: number | null
}

export interface LeaseOccupancy {
  unitId: string
  startDate: string
  endDate: string | null
  occupants: number | null // people on the lease; null = unknown
}

export interface Occupancy {
  occupiedUnits: number
  people: number | null // null if any occupied lease has unknown people
}

export type FlagReason = 'occupancy_change' | 'possible_leak_or_excess' | 'no_comparable_history'

export interface BillAnalysis {
  billId: string
  periodEnd: string
  usage: number | null
  cost: number | null
  occupancy: Occupancy
  usagePerOccupiedUnit: number | null
  usagePerPerson: number | null
  trailingAverage: number | null // same-occupancy prior bills only
  comparableBills: number
  pctAboveAverage: number | null
  flagged: boolean
  reason: FlagReason | null
  action: string | null
}

export const FLAG_THRESHOLD = 0.5 // more than 50% above trailing average
export const MIN_COMPARABLE_BILLS = 2 // fewer same-occupancy bills is too thin to call a leak

export function occupancyOn(date: string, leases: LeaseOccupancy[]): Occupancy {
  const active = leases.filter((l) => l.startDate <= date && (l.endDate === null || l.endDate >= date))
  const units = new Set(active.map((l) => l.unitId))
  const people = active.some((l) => l.occupants === null)
    ? null
    : active.reduce((n, l) => n + (l.occupants ?? 0), 0)
  return { occupiedUnits: units.size, people }
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function analyzeBills(bills: UtilityBill[], leases: LeaseOccupancy[]): BillAnalysis[] {
  const sorted = [...bills].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const out: BillAnalysis[] = []
  for (const bill of sorted) {
    const occ = occupancyOn(bill.periodEnd, leases)
    const prior = out.filter((p) => p.usage !== null && p.occupancy.occupiedUnits === occ.occupiedUnits)
    const priorAll = out.filter((p) => p.usage !== null)
    const avg = prior.length ? prior.reduce((s, p) => s + (p.usage as number), 0) / prior.length : null
    const pct = avg !== null && avg > 0 && bill.usage !== null ? bill.usage / avg - 1 : null

    let flagged = false
    let reason: FlagReason | null = null
    let action: string | null = null
    if (bill.usage !== null && pct !== null && pct > FLAG_THRESHOLD && prior.length >= MIN_COMPARABLE_BILLS) {
      flagged = true
      reason = 'possible_leak_or_excess'
      action = 'Same occupancy as earlier bills but usage is well above average: check for a leak or excess use; confirm with the next bill.'
    } else if (bill.usage !== null && priorAll.length > 0 && (pct === null || pct > FLAG_THRESHOLD)) {
      // No same-occupancy history: compare against all history, but label it an occupancy change.
      const allAvg = priorAll.reduce((s, p) => s + (p.usage as number), 0) / priorAll.length
      if (allAvg > 0 && bill.usage / allAvg - 1 > FLAG_THRESHOLD) {
        flagged = true
        reason = 'occupancy_change'
        action = 'Occupancy differs from earlier bills; usage per occupied unit and per person is the fair check. Confirm with the next bill.'
      }
    }
    if (!flagged && bill.usage !== null && prior.length === 0 && priorAll.length === 0) {
      reason = 'no_comparable_history'
    }

    out.push({
      billId: bill.id,
      periodEnd: bill.periodEnd,
      usage: bill.usage,
      cost: bill.cost,
      occupancy: occ,
      usagePerOccupiedUnit:
        bill.usage !== null && occ.occupiedUnits > 0 ? round2(bill.usage / occ.occupiedUnits) : null,
      usagePerPerson: bill.usage !== null && occ.people ? round2(bill.usage / occ.people) : null,
      trailingAverage: avg === null ? null : round2(avg),
      comparableBills: prior.length,
      pctAboveAverage: pct === null ? null : round2(pct),
      flagged,
      reason,
      action,
    })
  }
  return out
}

export function attributionNote(scope: MeterScope, sharedUnits: string[] = []): string {
  if (scope === 'building') return 'One meter for the whole building: usage cannot be pinned on one tenant.'
  if (scope === 'shared') return `Shared meter (${sharedUnits.join(' + ') || 'units not recorded'}): usage cannot be pinned on one tenant.`
  return 'Single-unit meter: usage reflects that unit only.'
}
