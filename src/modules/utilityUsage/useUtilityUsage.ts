import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../shared/auth/AuthContext'
import { analyzeBills, docLoadPlan, type LeaseOccupancy } from './utilityUsageLogic'
import {
  archiveBill, createBill, restoreBill, getMeterSettings, listBills, listDocOptions, listDocOptionsByIds, listLeaseOccupancy, listUnitOptions, saveMeterSettings,
  type BillInput, type DocOption, type UnitOption, type MeterSettings, type UtilityBillRow,
} from './utilityUsageQueries'

export function useUtilityUsage(propertyId: string, utilityRecordId: string, editing = false) {
  const { accountId } = useAuth()
  const [allBills, setAllBills] = useState<UtilityBillRow[]>([])
  const [leases, setLeases] = useState<LeaseOccupancy[]>([])
  const [meter, setMeter] = useState<MeterSettings>({ meter_scope: null, occupancy_known_from: null, meter_note: null, shared_unit_ids: null })
  const [units, setUnits] = useState<UnitOption[]>([])
  const [docs, setDocs] = useState<DocOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(async () => {
    if (!accountId) return
    setLoading(true)
    const [b, m, l, un] = await Promise.all([
      listBills(accountId, utilityRecordId),
      getMeterSettings(utilityRecordId),
      listLeaseOccupancy(accountId, propertyId),
      listUnitOptions(accountId, propertyId),
    ])
    setLoading(false)
    const failed = b.error ?? m.error ?? l.error ?? un.error
    if (failed) { setError(failed.message || 'Could not load usage'); return }
    setError(null)
    setAllBills(b.data ?? [])
    if (m.data) setMeter(m.data)
    setLeases(l.data)
    setUnits(un.data)
  }, [accountId, propertyId, utilityRecordId])

  useEffect(() => { refresh() }, [refresh])

  // Documents: only what this panel needs (see docLoadPlan); refreshed when Edit opens or the bills change.
  const docKey = JSON.stringify(docLoadPlan(editing, allBills))
  useEffect(() => {
    if (!accountId || loading) return
    const plan = JSON.parse(docKey) as ReturnType<typeof docLoadPlan>
    if (plan.mode === 'none') return
    let live = true
    const read = plan.mode === 'all' ? listDocOptions(accountId, propertyId) : listDocOptionsByIds(accountId, propertyId, plan.ids)
    read.then((r) => { if (!live) return; if (r.error) setError(r.error.message); else setDocs(r.data) })
    return () => { live = false }
  }, [accountId, propertyId, docKey, loading])

  const bills = useMemo(() => allBills.filter((x) => !x.archived), [allBills])
  const archivedBills = useMemo(() => allBills.filter((x) => x.archived), [allBills])
  const analysis = useMemo(
    () => analyzeBills(bills.map((x) => ({ id: x.id, periodEnd: x.period_end, usage: x.usage, cost: x.cost })), leases, meter.occupancy_known_from),
    [bills, leases, meter.occupancy_known_from],
  )
  const usageUnit = [...bills].reverse().find((b) => b.usage_unit)?.usage_unit ?? ''

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setSaving(true)
    const { error: e } = await fn()
    setSaving(false)
    if (e) { setError(e.message); return false }
    setError(null)
    await refresh()
    return true
  }
  const addBill = async (input: BillInput) => !!accountId && run(() => createBill(accountId, propertyId, utilityRecordId, input))
  const removeBill = (id: string) => run(() => archiveBill(id))
  const putBack = (id: string) => run(() => restoreBill(id))
  const saveMeter = (input: MeterSettings) => run(() => saveMeterSettings(utilityRecordId, input))

  return { units, docs, bills, archivedBills, putBack, analysis, meter, usageUnit, loading, error, saving, addBill, removeBill, saveMeter }
}
