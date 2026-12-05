import { formatDateOnly } from '../../shared/dateFormat'
import type { UtilityBillRow } from './utilityUsageQueries'

// Archived bills stay out of the chart and the comparison; Restore puts one back.
export function ArchivedBills({ bills, saving, onRestore }: { bills: UtilityBillRow[]; saving: boolean; onRestore: (id: string) => void }) {
  if (bills.length === 0) return <p className="usage-hint">No archived bills.</p>
  return (
    <ul className="usage-archived">
      {bills.map((b) => (
        <li key={b.id}>
          {formatDateOnly(b.period_end)}: {b.usage === null ? 'usage not confirmed' : `${b.usage}${b.usage_unit ? ` ${b.usage_unit}` : ''}`}
          {' '}<button type="button" disabled={saving} onClick={() => onRestore(b.id)}>Restore</button>
        </li>
      ))}
    </ul>
  )
}
