import type { OccupancySnapshot } from './useOccupancySnapshot'

interface OccupancySnapshotCardProps {
  loading: boolean
  error: string | null
  snapshot: OccupancySnapshot
}

// "3 of 3 units occupied, all with a current lease"; fallback units are named.
export function occupancyRateText(s: { rentedUnits: number; totalUnits: number; fromStatusUnits: number }): string {
  const base = `${s.rentedUnits} of ${s.totalUnits} units occupied`
  if (s.rentedUnits === 0) return base
  if (s.fromStatusUnits === 0) return `${base}, ${s.rentedUnits === s.totalUnits ? 'all' : 'all occupied'} with a current lease`
  return `${base}, ${s.rentedUnits - s.fromStatusUnits} with a current lease and ${s.fromStatusUnits} counted from status because no lease is on file`
}

export const storedStatusLabel = (status: string) => (status.trim() === '' ? 'Not set' : status)

const percentFormatter = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 })

export function OccupancySnapshotCard({ loading, error, snapshot }: OccupancySnapshotCardProps) {
  if (loading) {
    return <p>Loading…</p>
  }

  if (error) {
    return <p role="alert">{error}</p>
  }

  if (snapshot.totalUnits === 0) {
    return <p className="empty-state">No units logged yet — add units in the Overview tab to see occupancy.</p>
  }

  return (
    <dl>
      <dt>Occupancy rate</dt>
      <dd>
        {snapshot.occupancyRate !== null ? percentFormatter.format(snapshot.occupancyRate) : '—'}, {occupancyRateText(snapshot)}
      </dd>

      {Object.entries(snapshot.byStatus).map(([status, count]) => (
        <div key={status}>
          <dt>Stored status: {storedStatusLabel(status)}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  )
}
