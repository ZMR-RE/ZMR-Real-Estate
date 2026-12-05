import { unitStatusIssue } from '../propertyKpi/occupancy'

interface UnitOccupancyNoteProps {
  status: string
  hasCurrentLease: boolean
  // Active values of the account's live unit_status pick list.
  listValues: string[] | null
}

// ZMRRE-136: the unit card's occupancy line. Occupied = a current lease; the
// stored status is only a label, and a warning shows on a real conflict.
export function UnitOccupancyNote({ status, hasCurrentLease, listValues }: UnitOccupancyNoteProps) {
  const issue = unitStatusIssue(status, hasCurrentLease, listValues)
  return (
    <>
      <p className="unit-occupancy" data-occupied={hasCurrentLease ? 'true' : 'false'}>
        {hasCurrentLease ? 'Occupied (current lease)' : 'Not occupied (no current lease)'}
      </p>
      {issue && (
        <p className="unit-rent-value--warning" role="status" tabIndex={0}>
          {issue}
        </p>
      )}
    </>
  )
}
