export const money = (v: number | string) =>
  '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export function longDate(iso: string, monthOnly = false): string {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-US', monthOnly ? { month: 'long', year: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}
