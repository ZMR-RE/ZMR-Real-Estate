import { unitStatusNote, type OccupancyBasis } from '../propertyKpi/occupancy'

interface UnitOccupancyNoteProps {
  status: string
  basis: OccupancyBasis
  hasAnyLease: boolean
  // Active values of the account's live unit_status pick list.
  listValues: string[] | null
}

// ZMRRE-136: the unit card's occupancy line. Occupied = a current lease, or
// (no lease rows at all) an occupied/rented stored status. Warning only on a
// real conflict; the fallback and a not-in-list status are info, not warnings.
export function UnitOccupancyNote({ status, basis, hasAnyLease, listValues }: UnitOccupancyNoteProps) {
  const { warning, info } = unitStatusNote(status, basis, hasAnyLease, listValues)
  const occupied = basis !== 'none'
  return (
    <>
      <p className="unit-occupancy" data-occupied={occupied ? 'true' : 'false'} data-basis={basis}>
        {basis === 'lease' ? 'Occupied (current lease)' : basis === 'status' ? 'Occupied (no lease on file, counted from status)' : 'Not occupied (no current lease)'}
      </p>
      {warning && (
        <p className="unit-rent-value--warning" role="status" tabIndex={0}>
          {warning}
        </p>
      )}
      {info && basis !== 'status' && (
        <p className="field-hint" tabIndex={0}>
          {info}
        </p>
      )}
    </>
  )
}
