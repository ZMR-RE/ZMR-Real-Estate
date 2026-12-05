import { useId, useState, type FormEvent } from 'react'
import { CurrencyAmountInput } from '../../shared/CurrencyAmountInput'
import { USAGE_UNITS, docDisplayName, usageUnitFor } from './utilityUsageLogic'
import type { BillInput, DocOption } from './utilityUsageQueries'

interface Props { docs: DocOption[]; utilityType: string; saving: boolean; onSave: (input: BillInput) => Promise<boolean>; onCancel: () => void }

const USAGE_PATTERN = /^\d+(\.\d{1,2})?$/

export function UsageBillForm({ docs, utilityType, saving, onSave, onCancel }: Props) {
  const uid = useId()
  const [date, setDate] = useState('')
  const [usage, setUsage] = useState('')
  const fixedUnit = usageUnitFor(utilityType)
  const [unit, setUnit] = useState<string>(fixedUnit ?? '')
  const [cost, setCost] = useState('')
  const [docId, setDocId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (usage !== '' && !USAGE_PATTERN.test(usage)) { setError('Usage: digits with up to 2 decimals'); return }
    setError(null)
    const ok = await onSave({
      period_end: date,
      usage: usage === '' ? null : Number(usage),
      usage_unit: unit.trim() || null,
      cost: cost === '' ? null : Number(cost),
      source_document_id: docId || null,
    })
    if (ok) { setDate(''); setUsage(''); setCost('') }
  }

  return (
    <form className="usage-bill-form" onSubmit={submit}>
      <h4>Add bill</h4>
      <label htmlFor={`ub_date-${uid}`}>Bill date<span className="required-marker">*</span></label>
      <input id={`ub_date-${uid}`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      <label htmlFor={`ub_usage-${uid}`}>Usage</label>
      <input id={`ub_usage-${uid}`} inputMode="decimal" value={usage} onChange={(e) => setUsage(e.target.value)} />
      <label htmlFor={`ub_unit-${uid}`}>Usage unit</label>
      {fixedUnit
        ? <input id={`ub_unit-${uid}`} value={fixedUnit} readOnly />
        : (
          <select id={`ub_unit-${uid}`} value={unit} onChange={(e) => setUnit(e.target.value)} required>
            <option value="">Choose a unit</option>
            {USAGE_UNITS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        )}
      <label htmlFor={`ub_cost-${uid}`}>Cost ($)</label>
      <CurrencyAmountInput id={`ub_cost-${uid}`} value={cost} onValueChange={setCost} />
      <label htmlFor={`ub_doc-${uid}`}>Bill document (from this property's Documents)</label>
      <select id={`ub_doc-${uid}`} value={docId} onChange={(e) => setDocId(e.target.value)}>
        <option value="">None</option>
        {docs.map((d) => <option key={d.id} value={d.id}>{docDisplayName(d)}</option>)}
      </select>
      {error && <p role="alert">{error}</p>}
      <div className="usage-bill-form-actions">
        <button type="submit" disabled={saving || !date}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
