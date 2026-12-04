import { useEffect, useMemo, useState } from 'react'
import { buildYearModel } from './rentYearLogic'
import { loadRentYear } from './rentLogQueries'
import type { YearData } from './rentLogTypes'

export function useRentYear(initialYear: number) {
  const [year, setYear] = useState(initialYear)
  const [data, setData] = useState<YearData | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void loadRentYear(year).then((res) => { if (live) { setData(res.data); setError(res.error) } })
    return () => { live = false }
  }, [year])
  const model = useMemo(() => (data ? buildYearModel(data, year) : null), [data, year])
  return { year, model, error, prev: () => setYear(year - 1), next: () => setYear(year + 1) }
}
