import { useEffect, useState } from 'react'
import { useAuth } from '../../shared/auth/AuthContext'
import { listUtilityRecords, type UtilityRecord } from '../utilities/utilitiesQueries'
import { useUtilityUsage } from './useUtilityUsage'
import { latestFlag } from './utilityUsageLogic'

function Note({ propertyId, record }: { propertyId: string; record: UtilityRecord }) {
  const u = useUtilityUsage(propertyId, record.id)
  const flag = latestFlag(u.analysis)
  return (
    <li>
      <b>{record.utility_type}</b> ({record.responsibility === 'Owner' ? 'owner pays' : record.responsibility.toLowerCase()}): building meter, shared by all units.
      {flag ? ` Flag on the newest bill: ${flag.ratioToAverage ?? flag.ratioToOverall}x the earlier average.` : ''} Details are in the property's Utility records box.
    </li>
  )
}

// Unit cards list only that unit's own records; this adds the building-level meters that include the unit.
export function BuildingMeterNotes({ propertyId }: { propertyId: string }) {
  const { accountId } = useAuth()
  const [records, setRecords] = useState<UtilityRecord[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!accountId) return
    let live = true
    listUtilityRecords(accountId, propertyId, null).then(({ data, error: e }) => {
      if (!live) return
      if (e) { setError(e.message); return }
      setRecords((data ?? []).filter((r) => r.responsibility === 'Owner' || r.responsibility === 'Split'))
    })
    return () => { live = false }
  }, [accountId, propertyId])
  if (error) return <p role="alert">{error}</p>
  if (records.length === 0) return null
  return <ul className="usage-building-notes">{records.map((r) => <Note key={r.id} propertyId={propertyId} record={r} />)}</ul>
}
