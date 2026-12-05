// Fixes a real, reported defect: PickListSelect briefly labeled a
// genuinely active value "(archived)" the instant Edit opened, because
// usePickListOptions' activeOptions starts empty (loading=true) for one
// render before its fetch resolves — any non-blank current value looked
// "not found among active options" during that window, active or not.
//
// While loading, a value not yet found among (still-empty) activeOptions
// is shown under its own plain label, not guessed as archived. Only once
// loading has finished and the value is still absent from activeOptions
// is it actually archived — and must still render as the selected option,
// labeled, so an existing record never appears to silently lose its value.
export interface CurrentValueOption {
  value: string
  label: string
}

export function resolveCurrentValueOption(
  value: string,
  activeOptions: { value: string }[],
  loading: boolean,
  // ZMRRE-136: every option incl. archived. When given, a value that is in
  // the list but archived reads "(archived)"; a value absent from the list
  // entirely (free text, e.g. "occupied") reads "(not in list)". Omitted =
  // old behavior for callers that cannot tell the two apart.
  allOptions?: { value: string }[],
): CurrentValueOption | null {
  if (value === '') return null
  if (activeOptions.some((o) => o.value === value)) return null
  if (loading) return { value, label: value }
  const known = allOptions === undefined || allOptions.some((o) => o.value === value)
  return { value, label: `${value} ${known ? '(archived)' : '(not in list)'}` }
}
