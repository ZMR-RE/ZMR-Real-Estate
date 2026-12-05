import { useEffect, useState } from 'react'
import { useAuth } from '../../shared/auth/AuthContext'
import { listUnits, type Unit } from '../units/unitsQueries'
import { listLeaseOccupancy } from '../utilityUsage/utilityUsageQueries'
import { countOccupancy, type LeaseDates } from './occupancy'

export interface OccupancySnapshot {
  totalUnits: number
  rentedUnits: number
  fromStatusUnits: number
  occupancyRate: number | null
  byStatus: Record<string, number>
}

// Roadmap 7.13's Occupancy Snapshot card — computed from the same units
// data the Overview tab's Units box already manages (7.2), nothing new
// to store.
export function useOccupancySnapshot(propertyId: string) {
  const { accountId } = useAuth()
  const [units, setUnits] = useState<Unit[]>([])
  const [leases, setLeases] = useState<LeaseDates[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accountId) return
    setLoading(true)
    Promise.all([listUnits(accountId, propertyId), listLeaseOccupancy(accountId, propertyId)]).then(
      ([{ data, error: fetchError }, { data: leaseRows, error: leaseError }]) => {
        setLoading(false)
        if (fetchError || leaseError) {
          setError((fetchError ?? leaseError)?.message ?? 'Could not load occupancy')
          return
        }
        setError(null)
        setUnits((data ?? []).filter((u) => !u.archived))
        setLeases(leaseRows)
      },
    )
  }, [accountId, propertyId])

  const { byStatus, totalUnits, rentedUnits, fromStatusUnits } = countOccupancy(units, leases)

  const snapshot: OccupancySnapshot = {
    totalUnits,
    rentedUnits,
    fromStatusUnits,
    occupancyRate: totalUnits > 0 ? rentedUnits / totalUnits : null,
    byStatus,
  }

  return { snapshot, loading, error }
}
