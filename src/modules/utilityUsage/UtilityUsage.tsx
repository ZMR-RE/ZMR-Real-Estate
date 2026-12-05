import { useState } from 'react'
import { UsageChart } from './UsageChart'
import { UsageBillForm } from './UsageBillForm'
import { UsageBillTable } from './UsageBillTable'
import { useUtilityUsage } from './useUtilityUsage'
import type { MeterScope } from './utilityUsageLogic'

interface Props { propertyId: string; utilityRecordId: string; editing: boolean }

const SCOPES: { value: MeterScope; label: string }[] = [
  { value: 'building', label: 'Whole building' }, { value: 'shared', label: 'Shared by some units' }, { value: 'unit', label: 'One unit' },
]

// Usage over time for one utility record, inside the existing Utility records box (roadmap 7.56).
export function UtilityUsage({ propertyId, utilityRecordId, editing }: Props) {
  const u = useUtilityUsage(propertyId, utilityRecordId)
  const [adding, setAdding] = useState(false)
  if (u.loading) return <p>Loading…</p>
  const hasBills = u.analysis.length > 0
  return (
    <div className="usage-section">
      {u.error && <p role="alert">{u.error}</p>}
      {hasBills && <UsageChart rows={u.analysis} unit={u.usageUnit} />}
      {hasBills && <UsageBillTable rows={u.analysis} unit={u.usageUnit} scope={u.meter.meter_scope} editing={editing} onArchive={u.removeBill} />}
      {!hasBills && !editing && u.meter.meter_scope && <p className="usage-meter-note">{u.meter.meter_scope === 'building' ? 'One meter for the whole building: usage cannot be pinned on one tenant.' : ''}</p>}
      {editing && (
        <>
          <label htmlFor={`scope-${utilityRecordId}`}>Meter covers</label>
          <select id={`scope-${utilityRecordId}`} value={u.meter.meter_scope ?? ''} disabled={u.saving}
            onChange={(e) => u.saveMeter({ ...u.meter, meter_scope: (e.target.value || null) as MeterScope | null })}>
            <option value="">Not recorded</option>
            {SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <label htmlFor={`known-${utilityRecordId}`}>Occupancy is recorded from</label>
          <input id={`known-${utilityRecordId}`} type="date" value={u.meter.occupancy_known_from ?? ''} disabled={u.saving}
            onChange={(e) => u.saveMeter({ ...u.meter, occupancy_known_from: e.target.value || null })} />
          {adding
            ? <UsageBillForm defaultUnit={u.usageUnit} saving={u.saving} onSave={u.addBill} onCancel={() => setAdding(false)} />
            : <button type="button" onClick={() => setAdding(true)}>Add bill</button>}
        </>
      )}
    </div>
  )
}
