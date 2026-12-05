import type { BillAnalysis } from './utilityUsageLogic'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`

// Bars are drawn in a fixed-height box and the width follows the container, so the newest
// (right-most) bar is always visible on a phone. Colors are theme tokens only.
export function UsageChart({ rows, unit }: { rows: BillAnalysis[]; unit: string }) {
  const shown = rows.filter((r) => r.usage !== null)
  if (shown.length === 0) return null
  const max = Math.max(...shown.map((r) => r.usage as number), 1)
  return (
    <div className="usage-chart" role="img" aria-label={`Usage per bill${unit ? ` in ${unit}` : ''}`}>
      {shown.map((r) => (
        <div key={r.billId} className="usage-chart-col" title={`${r.periodEnd}: ${r.usage}${unit ? ` ${unit}` : ''}`}>
          <span className="usage-chart-value">{r.usage}</span>
          <div className={`usage-chart-bar${r.kind === 'high' ? ' is-high' : r.kind === 'low' ? ' is-low' : ''}`} style={{ height: `${((r.usage as number) / max) * 100}%` }} />
          <span className="usage-chart-label">{monthYear(r.periodEnd)}</span>
        </div>
      ))}
    </div>
  )
}
