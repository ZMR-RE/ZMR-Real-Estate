import { useState, type FormEvent } from 'react'
import { CurrencyAmountInput } from '../../shared/CurrencyAmountInput'
import type { BillInput } from './utilityUsageQueries'

interface Props { defaultUnit: string; saving: boolean; onSave: (input: BillInput) => Promise<boolean>; onCancel: () => void }

const USAGE_PATTERN = /^\d+(\.\d{1,2})?$/

export function UsageBillForm({ defaultUnit, saving, onSave, onCancel }: Props) {
  const [date, setDate] = useState('')
  const [usage, setUsage] = useState('')
  const [unit, setUnit] = useState(defaultUnit)
  const [cost, setCost] = useState('')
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
      source_document_id: null,
    })
    if (ok) { setDate(''); setUsage(''); setCost('') }
  }

  return (
    <form className="usage-bill-form" onSubmit={submit}>
      <h4>Add bill</h4>
      <label htmlFor="ub_date">Bill date<span className="required-marker">*</span></label>
      <input id="ub_date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      <label htmlFor="ub_usage">Usage</label>
      <input id="ub_usage" inputMode="decimal" value={usage} onChange={(e) => setUsage(e.target.value)} />
      <label htmlFor="ub_unit">Usage unit (e.g. thousand gallons, therms)</label>
      <input id="ub_unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
      <label htmlFor="ub_cost">Cost ($)</label>
      <CurrencyAmountInput id="ub_cost" value={cost} onValueChange={setCost} />
      {error && <p role="alert">{error}</p>}
      <div className="usage-bill-form-actions">
        <button type="submit" disabled={saving || !date}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
