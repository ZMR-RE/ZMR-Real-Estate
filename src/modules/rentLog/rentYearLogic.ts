import type { Dot, RentMonthRow, YearData, YearProperty } from './rentLogTypes'
import { DOT_LABEL, activeIn, isoDay } from './rentLogLogic'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOT: Record<RentMonthRow['status'], Dot> = { paid_on_time: 'g', paid_in_grace: 'y', partly_paid: 'r', late: 'r', due: 'o' }
export const MONTH_NAMES = MON

// Twelve dots per unit for one calendar year. A month without a feed row is the due state
// (outlined) when the lease covers a month that has not started yet, otherwise no record.
// On-time rate = months paid on time / months with a paid, partly paid or late result.
export function buildYearModel(data: YearData, year: number, today = isoDay()): YearProperty[] {
  const thisMonth = today.slice(0, 8) + '01'
  return data.properties.map((property) => {
    const rows = data.units.filter((u) => u.property_id === property.id).map((unit) => {
      const lease = data.leases.find((l) => l.unit_id === unit.id) ?? null
      const um = data.months.filter((m) => m.unit_id === unit.id)
      const dots: Dot[] = []
      for (let i = 0; i < 12; i++) {
        const key = `${year}-${String(i + 1).padStart(2, '0')}-01`
        const r = um.find((m) => m.period_month === key)
        dots.push(r ? DOT[r.status] : key >= thisMonth && activeIn(lease, key) ? 'o' : 'n')
      }
      const counted = um.filter((m) => m.period_month.startsWith(String(year)) && m.status !== 'due')
      const onTime = counted.filter((m) => m.status === 'paid_on_time').length
      return { unit, dots, labels: dots.map((d, i) => `${MON[i]}: ${DOT_LABEL[d].toLowerCase()}`), rate: counted.length ? Math.round((100 * onTime) / counted.length) : null }
    })
    return { property, name: property.name || property.address || 'Property', rows }
  }).filter((p) => p.rows.length > 0)
}
