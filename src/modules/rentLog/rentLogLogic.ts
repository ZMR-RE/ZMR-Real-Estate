import type { Dot, LeaseEnd, LeaseEndItem, MessageKind, RentLease, RentLogData, RentMonthModel, RentMonthRow, UnitRowModel } from './rentLogTypes'

const n = (v: number | string | null | undefined) => Number(v ?? 0)
const shortDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const STALE_AFTER_HOURS = 36
export const DOT_LABEL: Record<Dot, string> = { g: 'On time', y: 'Paid in grace', r: 'Late or short', n: 'No record', o: 'Due, not paid yet' }
export const DOT_SYMBOL: Record<Dot, string> = { g: '✓', y: '~', r: '✕', n: '–', o: '' }

// Oldest feed refresh in view; stale when older than 36 hours (ZMRRE-82 computed_at).
export function feedStale(computedAt: string | null, now = Date.now()): boolean {
  if (!computedAt) return false
  return now - new Date(computedAt).getTime() > STALE_AFTER_HOURS * 3600 * 1000
}

// A lease covers a month when it starts on or before the month's last day and has not ended before the month starts.
export function activeIn(lease: { start_date: string; end_date: string | null } | null, month: string): boolean {
  if (!lease) return false
  return lease.start_date < addMonths(month, 1) && (!lease.end_date || lease.end_date >= month)
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
}

const DOT: Record<RentMonthRow['status'], Dot> = { paid_on_time: 'g', paid_in_grace: 'y', partly_paid: 'r', late: 'r', due: 'o' }

function statusFor(row: RentMonthRow | undefined, leaseActive = false): Pick<UnitRowModel, 'statusText' | 'statusTone'> {
  if (!row && leaseActive) return { statusText: 'Due', statusTone: 'due' }
  if (!row) return { statusText: 'No rent record', statusTone: 'due' }
  const paidOn = row.paid_in_full_on ? ` · ${shortDate(row.paid_in_full_on)}` : ''
  switch (row.status) {
    case 'paid_on_time': return { statusText: `Paid on time${paidOn}`, statusTone: 'ok' }
    case 'paid_in_grace': return { statusText: `Paid in grace${paidOn}`, statusTone: 'part' }
    case 'partly_paid': return { statusText: 'Partly paid', statusTone: 'part' }
    case 'late': return { statusText: 'Late', statusTone: 'late' }
    default: return { statusText: `Due · grace to ${shortDate(row.grace_end_on)}`, statusTone: 'due' }
  }
}

// month is the first day of the selected month (YYYY-MM-01). Owed comes from
// v_rent_owed_lines (earlier unpaid months included); nothing here adds money
// across property entities except the owner overview totals, which the picture
// labels as overview only.
export const LEASE_WARN_DAYS = 90
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Lease ends within 90 days of today (and has not ended yet); null otherwise.
export function leaseEndInfo(lease: RentLease | null, today: string): LeaseEnd | null {
  if (!lease?.end_date) return null
  const days = Math.round((Date.parse(lease.end_date) - Date.parse(today)) / 86400000)
  if (days < 0 || days > LEASE_WARN_DAYS) return null
  return { endDate: lease.end_date, days, rent: n(lease.rent_amount), outreach: lease.renewal_outreach_date }
}

export function buildMonthModel(data: RentLogData, month: string, today = isoDay()): RentMonthModel {
  const last6 = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5))
  const properties = data.properties.map((property) => {
    const units = data.units.filter((u) => u.property_id === property.id)
    const rows: UnitRowModel[] = units.map((unit) => {
      const unitMonths = data.months.filter((m) => m.unit_id === unit.id)
      const cur = unitMonths.find((m) => m.period_month === month)
      const lease = data.leases.find((l) => l.unit_id === unit.id) ?? null
      const owedLines = data.owedLines.filter((o) => o.unit_id === unit.id && o.period_month <= month)
      const messages = {} as UnitRowModel['messages']
      for (const kind of ['invoice', 'receipt', 'late_notice'] as MessageKind[]) {
        const msg = data.messages.find((x) => x.unit_id === unit.id && x.period_month === month && x.kind === kind)
        messages[kind] = { state: msg?.state ?? 'none', sent_on: msg?.sent_on ?? null }
      }
      return {
        unit, tenants: lease?.tenants ?? [], lease,
        rent: cur ? n(cur.amount_due) : activeIn(lease, month) ? n(lease?.rent_amount) : 0,
        paid: cur ? n(cur.amount_paid) : 0,
        owed: owedLines.reduce((s, o) => s + n(o.owed), 0),
        ...statusFor(cur, activeIn(lease, month)),
        dots: last6.map((m) => { const r = unitMonths.find((x) => x.period_month === m); return r ? DOT[r.status] : activeIn(lease, m) && m >= month ? 'o' : 'n' }),
        payments: data.payments.filter((p) => p.unit_id === unit.id && p.period_month === month && !p.voided_at),
        messages, owedLines, leaseEnd: leaseEndInfo(lease, today),
      }
    })
    const due = rows.reduce((s, r) => s + r.rent, 0)
    const paid = rows.reduce((s, r) => s + r.paid, 0)
    const owed = rows.reduce((s, r) => s + r.owed, 0)
    const mine = data.months.filter((m) => m.period_month === month && units.some((u) => u.id === m.unit_id))
    const graceEnd = mine.map((m) => m.grace_end_on).sort()[0] ?? null
    const receiptsReady = rows.filter((r) => r.messages.receipt.state === 'drafted').length
    return { graceEnd, receiptsReady, owedUnitCount: rows.filter((r) => r.owed > 0).length, property, name: property.name || property.address || 'Property', rows, due, paid, owed, allPaid: rows.length > 0 && owed === 0 && rows.every((r) => r.statusTone === 'ok' || r.statusText.startsWith('Paid')) }
  })
  const rows = properties.flatMap((p) => p.rows)
  const leaseEnds: LeaseEndItem[] = properties.flatMap((p) => p.rows.filter((r) => r.leaseEnd).map((r) => ({ ...(r.leaseEnd as NonNullable<typeof r.leaseEnd>), propertyName: p.name, unitLabel: r.unit.unit_label }))).sort((a, b) => a.days - b.days)
  const counted = data.ontime.reduce((s, o) => s + o.months_counted, 0)
  const onTime = data.ontime.reduce((s, o) => s + o.months_on_time, 0)
  const stamps = data.months.map((m) => m.computed_at).filter((x): x is string => !!x).sort()
  return {
    properties, leaseEnds,
    computedAt: stamps.length ? stamps[stamps.length - 1] : null,
    graceEnd: data.months.filter((m) => m.period_month === month).map((m) => m.grace_end_on).sort()[0] ?? null,
    dueOn: data.months.filter((m) => m.period_month === month).map((m) => m.due_on).sort()[0] ?? null,
    totals: {
      expected: rows.reduce((s, r) => s + r.rent, 0), collected: rows.reduce((s, r) => s + r.paid, 0),
      owed: rows.reduce((s, r) => s + r.owed, 0), unitsPaid: rows.filter((r) => r.statusText.startsWith('Paid')).length,
      units: rows.filter((r) => r.rent > 0 || r.statusText !== 'No rent record').length, owedUnits: rows.filter((r) => r.owed > 0).length,
      onTimeRate: counted > 0 ? Math.round((100 * onTime) / counted) : null, onTimeOf: onTime, onTimeCounted: counted,
    },
  }
}
