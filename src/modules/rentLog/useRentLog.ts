import { useCallback, useEffect, useMemo, useState } from 'react'
import { addMonths, buildMonthModel } from './rentLogLogic'
import { loadRentLog } from './rentLogQueries'
import type { RentLogData } from './rentLogTypes'

const firstOfMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`

export function useRentLog() {
  const [month, setMonth] = useState(firstOfMonth())
  const [data, setData] = useState<RentLogData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    const res = await loadRentLog(month)
    setData(res.data); setError(res.error); setLoading(false)
  }, [month])

  useEffect(() => { void refresh() }, [refresh])
  const model = useMemo(() => (data ? buildMonthModel(data, month) : null), [data, month])
  return {
    month, model, loading, error, open,
    prev: () => setMonth(addMonths(month, -1)), next: () => setMonth(addMonths(month, 1)),
    toggle: (unitId: string) => setOpen((cur) => (cur === unitId ? null : unitId)),
  }
}
