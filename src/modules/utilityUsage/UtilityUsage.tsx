import { useState } from 'react'
import { UsageChart } from './UsageChart'
import { UsageBillForm } from './UsageBillForm'
import { UsageBillTable } from './UsageBillTable'
import { useUtilityUsage } from './useUtilityUsage'
import type { DocOption } from './utilityUsageQueries'
import { attributionNote } from './utilityUsageLogic'
import { ArchivedBills } from './ArchivedBills'
import { MeterSettingsForm } from './MeterSettingsForm'

interface Props { propertyId: string; utilityRecordId: string; utilityType: string; editing: boolean }

// Usage over time for one utility record, inside the existing Utility records box (roadmap 7.56).
export function UtilityUsage({ propertyId, utilityRecordId, utilityType, editing }: Props) {
  const u = useUtilityUsage(propertyId, utilityRecordId, editing)
  const [adding, setAdding] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  if (u.loading) return <p>Loading…</p>
  const docMap: Record<string, DocOption> = {}
  for (const b of u.bills) { const d = b.source_document_id ? u.docs.find((x) => x.id === b.source_document_id) : undefined; if (d) docMap[b.id] = d }
  const hasBills = u.analysis.length > 0
  return (
    <div className="usage-section">
      {u.error && <p role="alert">{u.error}</p>}
      {hasBills && <UsageChart rows={u.analysis} unit={u.usageUnit} />}
      {hasBills && <UsageBillTable docs={docMap} rows={u.analysis} unit={u.usageUnit} scope={u.meter.meter_scope} sharedUnits={u.units.filter((x) => (u.meter.shared_unit_ids ?? []).includes(x.id)).map((x) => x.unit_label)} editing={editing} onArchive={u.removeBill} />}
      {!hasBills && (
        <>
          {u.meter.meter_scope && <p className="usage-meter-note">{attributionNote(u.meter.meter_scope, u.units.filter((x) => (u.meter.shared_unit_ids ?? []).includes(x.id)).map((x) => x.unit_label))}</p>}
          <p className="usage-hint">No bills entered yet.</p>
        </>
      )}
      {editing && (
        <>
          <MeterSettingsForm key={JSON.stringify(u.meter)} recordId={utilityRecordId} initial={u.meter} units={u.units} saving={u.saving} onSave={u.saveMeter} />
          <label><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived bills ({u.archivedBills.length})</label>
          {showArchived && <ArchivedBills bills={u.archivedBills} saving={u.saving} onRestore={u.putBack} />}
          {adding
            ? <UsageBillForm docs={u.docs} utilityType={utilityType} saving={u.saving} onSave={u.addBill} onCancel={() => setAdding(false)} />
            : <button type="button" onClick={() => setAdding(true)}>Add bill</button>}
        </>
      )}
    </div>
  )
}
