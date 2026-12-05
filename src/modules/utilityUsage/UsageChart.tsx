import { useEffect, useState } from 'react'
import type { BillAnalysis } from './utilityUsageLogic'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`

// Width follows the container so the newest bar is always visible. Month labels show every Nth bar
// (and always the newest); values show only on the newest and flagged bars. Theme tokens only.
// At most 3 month labels below 600px, 6 above, so they never run together.
function useMaxLabels() {
  const query = '(max-width: 600px)'
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow ? 3 : 6
}

export function UsageChart({ rows, unit }: { rows: BillAnalysis[]; unit: string }) {
  const maxLabels = useMaxLabels()
  const shown = rows.filter((r) => r.usage !== null)
  if (shown.length === 0) return null
  const max = Math.max(...shown.map((r) => r.usage as number), 1)
  const step = Math.max(1, Math.ceil(shown.length / maxLabels))
  const last = shown.length - 1
  return (
    <div className="usage-chart" role="img" aria-label={`Usage per bill${unit ? ` in ${unit}` : ''}`}>
      {shown.map((r, i) => {
        const labelled = i === last || (i % step === 0 && last - i >= step)
        const valued = i === last || r.flagged
        return (
          <div key={r.billId} className={`usage-chart-col${i === last ? ' is-last' : ''}`} title={`${r.periodEnd}: ${r.usage}${unit ? ` ${unit}` : ''}`}>
            <div className="usage-chart-plot">
              {valued && <span className="usage-chart-value">{r.usage}</span>}
              <div className={`usage-chart-bar${r.kind === 'high' ? ' is-high' : r.kind === 'low' ? ' is-low' : ''}`} style={{ height: `${((r.usage as number) / max) * 80}%` }} />
            </div>
            <span className="usage-chart-label"><span>{labelled ? monthYear(r.periodEnd) : '\u00a0'}</span></span>
          </div>
        )
      })}
    </div>
  )
}
