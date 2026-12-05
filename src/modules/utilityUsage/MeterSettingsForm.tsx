import { useState } from 'react'
import type { UnitOption, MeterSettings } from './utilityUsageQueries'
import type { MeterScope } from './utilityUsageLogic'

const SCOPES: { value: MeterScope; label: string }[] = [
  { value: 'building', label: 'Whole building' }, { value: 'shared', label: 'Shared by some units' }, { value: 'unit', label: 'One unit' },
]
const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/

interface Props { recordId: string; initial: MeterSettings; units: UnitOption[]; saving: boolean; onSave: (m: MeterSettings) => Promise<boolean> }

// Held in local state until Save; Cancel puts the saved values back (box Edit standard).
export function MeterSettingsForm({ recordId, initial, units, saving, onSave }: Props) {
  const [draft, setDraft] = useState<MeterSettings>(initial)
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  const badDate = draft.occupancy_known_from !== null && (!FULL_DATE.test(draft.occupancy_known_from) || draft.occupancy_known_from < '1990-01-01')
  const picked = draft.shared_unit_ids ?? []
  return (
    <fieldset className="usage-meter-form">
      <legend>Meter and occupancy</legend>
      <label htmlFor={`scope-${recordId}`}>Meter covers</label>
      <select id={`scope-${recordId}`} value={draft.meter_scope ?? ''} disabled={saving}
        onChange={(e) => setDraft({ ...draft, meter_scope: (e.target.value || null) as MeterScope | null })}>
        <option value="">Not recorded</option>
        {SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
      {draft.meter_scope === 'shared' && units.map((un) => (
        <label key={un.id}>
          <input type="checkbox" disabled={saving} checked={picked.includes(un.id)}
            onChange={(e) => setDraft({ ...draft, shared_unit_ids: e.target.checked ? [...picked, un.id] : picked.filter((x) => x !== un.id) })} />
          {un.unit_label}
        </label>
      ))}
      <label htmlFor={`known-${recordId}`}>Occupancy is recorded from</label>
      <input id={`known-${recordId}`} type="date" min="1990-01-01" value={draft.occupancy_known_from ?? ''} disabled={saving}
        onChange={(e) => setDraft({ ...draft, occupancy_known_from: e.target.value || null })} />
      <p className="usage-hint">Until this date is set, bills show occupancy as not confirmed and nothing is flagged.</p>
      {badDate && <p role="alert">Enter a full date (year 1990 or later).</p>}
      <div className="usage-bill-form-actions">
        <button type="button" disabled={saving || !dirty || badDate} onClick={() => onSave(draft)}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" disabled={saving || !dirty} onClick={() => setDraft(initial)}>Cancel</button>
      </div>
    </fieldset>
  )
}
