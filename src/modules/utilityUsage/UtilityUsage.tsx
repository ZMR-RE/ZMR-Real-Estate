import { useState } from 'react'
import { UsageChart } from './UsageChart'
import { UsageBillForm } from './UsageBillForm'
import { UsageBillTable } from './UsageBillTable'
import { useUtilityUsage } from './useUtilityUsage'
import { MeterSettingsForm } from './MeterSettingsForm'

interface Props { propertyId: string; utilityRecordId: string; editing: boolean }

// Usage over time for one utility record, inside the existing Utility records box (roadmap 7.56).
export function UtilityUsage({ propertyId, utilityRecordId, editing }: Props) {
  const u = useUtilityUsage(propertyId, utilityRecordId)
  const [adding, setAdding] = useState(false)
  if (u.loading) return <p>Loading…</p>
  const docLabels: Record<string, string | null> = {}
  for (const b of u.bills) if (b.source_document_id) docLabels[b.id] = u.docs.find((d) => d.id === b.source_document_id)?.label ?? null
  const hasBills = u.analysis.length > 0
  return (
    <div className="usage-section">
      {u.error && <p role="alert">{u.error}</p>}
      {hasBills && <UsageChart rows={u.analysis} unit={u.usageUnit} />}
      {hasBills && <UsageBillTable docLabels={docLabels} rows={u.analysis} unit={u.usageUnit} scope={u.meter.meter_scope} sharedUnits={u.units.filter((x) => (u.meter.shared_unit_ids ?? []).includes(x.id)).map((x) => x.unit_label)} editing={editing} onArchive={u.removeBill} />}
      {!hasBills && !editing && u.meter.meter_scope && <p className="usage-meter-note">{u.meter.meter_scope === 'building' ? 'One meter for the whole building: usage cannot be pinned on one tenant.' : ''}</p>}
      {editing && (
        <>
          <MeterSettingsForm key={JSON.stringify(u.meter)} recordId={utilityRecordId} initial={u.meter} units={u.units} saving={u.saving} onSave={u.saveMeter} />
          {adding
            ? <UsageBillForm docs={u.docs} defaultUnit={u.usageUnit} saving={u.saving} onSave={u.addBill} onCancel={() => setAdding(false)} />
            : <button type="button" onClick={() => setAdding(true)}>Add bill</button>}
        </>
      )}
    </div>
  )
}
