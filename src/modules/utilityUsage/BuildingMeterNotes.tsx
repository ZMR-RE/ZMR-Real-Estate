import { useEffect, useState } from 'react'
import { useAuth } from '../../shared/auth/AuthContext'
import { formatDateOnly } from '../../shared/dateFormat'
import { listUtilityRecords, type UtilityRecord } from '../utilities/utilitiesQueries'
import { useUtilityUsage } from './useUtilityUsage'
import { countUnits, listUnitOptions } from './utilityUsageQueries'
import { latestFlag, meterAppliesToUnit } from './utilityUsageLogic'

function Note({ propertyId, record, unitCount, sharedNames }: { propertyId: string; record: UtilityRecord; unitCount: number; sharedNames: string[] }) {
  const u = useUtilityUsage(propertyId, record.id)
  const newest = u.analysis[u.analysis.length - 1]
  const flag = latestFlag(u.analysis)
  const who = record.responsibility === 'Owner' ? 'owner pays' : record.responsibility === 'Split' ? 'cost split' : 'tenant pays'
  const what = record.meter_scope === 'building'
    ? `building meter, shared by all ${unitCount || ''} units`.replace('  ', ' ')
    : sharedNames.length ? `shared by ${sharedNames.join(' + ')}` : 'meter shared with other units'
  return (
    <li>
      <b>{record.utility_type}:</b> {what} ({who}).
      {newest && newest.usage !== null && <> Latest bill {formatDateOnly(newest.periodEnd)}: {newest.usage}{u.usageUnit ? ` ${u.usageUnit}` : ''}.</>}
      {flag && <> <b>Flag:</b> {flag.ratioToAverage ?? flag.ratioToOverall}x the earlier average. {flag.action}</>}
      {' '}<a href="#utility-records">Open in the property's Utility records box</a>
    </li>
  )
}

// Read-only lines on a unit card for the building-level meters that include the unit. No chart, no Edit.
export function BuildingMeterNotes({ propertyId, unitId }: { propertyId: string; unitId: string }) {
  const { accountId } = useAuth()
  const [records, setRecords] = useState<UtilityRecord[]>([])
  const [unitCount, setUnitCount] = useState(0)
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!accountId) return
    let live = true
    Promise.all([listUtilityRecords(accountId, propertyId, null), countUnits(accountId, propertyId), listUnitOptions(accountId, propertyId)]).then(([r, n, un]) => {
      if (!live) return
      if (r.error) { setError(r.error.message); return }
      setRecords((r.data ?? []).filter((x) => meterAppliesToUnit(x, unitId)))
      setUnitCount(n)
      setNames(Object.fromEntries(un.data.map((x) => [x.id, x.unit_label])))
    })
    return () => { live = false }
  }, [accountId, propertyId, unitId])
  if (error) return <p role="alert">{error}</p>
  if (records.length === 0) return null
  return <ul className="usage-building-notes">{records.map((r) => <Note key={r.id} propertyId={propertyId} record={r} unitCount={unitCount} sharedNames={(r.shared_unit_ids ?? []).map((id) => names[id]).filter(Boolean)} />)}</ul>
}
