import { formatDateOnly } from '../../shared/dateFormat'
import { attributionNote, latestFlag, type BillAnalysis, type MeterScope } from './utilityUsageLogic'
import { monthYear } from './UsageChart'
import { BillDocumentLink } from './BillDocumentLink'
import type { DocOption } from './utilityUsageQueries'

const usd = (n: number | null) => (n === null ? 'Not confirmed' : n < 0 ? `-$${Math.abs(n).toFixed(2)}` : `$${n.toFixed(2)}`)
const num = (n: number | null) => (n === null ? 'Not confirmed' : String(n))

function occupancyText(r: BillAnalysis) {
  if (r.occupancy.unknown) return 'Not confirmed'
  if (r.occupancy.partial) return 'Part of period'
  return `${r.occupancy.fullUnits} unit${r.occupancy.fullUnits === 1 ? '' : 's'}`
}

interface Props { docs: Record<string, DocOption>; rows: BillAnalysis[]; unit: string; scope: MeterScope | null; sharedUnits: string[]; editing: boolean; onArchive: (id: string) => void }

export function UsageBillTable({ docs, rows, unit, scope, sharedUnits, editing, onArchive }: Props) {
  const flagged = latestFlag(rows)
  return (
    <>
      {scope && <p className="usage-meter-note">{attributionNote(scope, sharedUnits)}</p>}
      {flagged && (
        <div className={`usage-flag${flagged.kind === 'low' ? ' is-low' : ''}`} role="status">
          <b>
            {flagged.kind === 'low' ? 'Drop' : 'Flag'}: {monthYear(flagged.periodEnd)} usage is {flagged.ratioToAverage ?? flagged.ratioToOverall}x the average of{' '}
            {flagged.ratioToAverage !== null ? 'earlier bills with the same occupancy' : 'the earlier bills'} ({flagged.usage} vs {flagged.trailingAverage ?? flagged.overallAverage}{unit ? ` ${unit}` : ''}).
          </b>
          <br />{flagged.action}
        </div>
      )}
      <div className="table-scroll usage-table">
        <table>
          <thead><tr><th>Bill date</th><th>Usage{unit ? ` (${unit})` : ''}</th><th>Cost</th><th>Occupied for the period</th><th>Per occupied unit</th><th>Per person</th><th>Bill document</th>{editing && <th></th>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.billId} className={r.flagged ? 'usage-row-flag' : undefined}>
                <td data-label="Bill date">{formatDateOnly(r.periodEnd)}</td>
                <td data-label="Usage">{num(r.usage)}</td>
                <td data-label="Cost">{usd(r.cost)}</td>
                <td data-label="Occupied">{occupancyText(r)}</td>
                <td data-label="Per unit">{num(r.usagePerOccupiedUnit)}</td>
                <td data-label="Per person">{num(r.usagePerPerson)}</td>
                <td data-label="Bill document">{docs[r.billId] ? <BillDocumentLink doc={docs[r.billId]} /> : 'None'}</td>
                {editing && <td><button type="button" onClick={() => { if (window.confirm('Archive this bill? It leaves the chart and the comparison.')) onArchive(r.billId) }}>Archive</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
