import { describe, expect, it } from 'vitest'
import { docDisplayName, docLoadPlan, meterAppliesToUnit, usageUnitFor, analyzeBills, attributionNote, latestFlag, occupancyOver, type LeaseOccupancy } from './utilityUsageLogic'

// Fictional move-in dates; people counts unknown (null) like the real data today.
const moveIn = (unit: string, d: string): LeaseOccupancy => ({ unitId: unit, startDate: d, endDate: null, occupants: null })
const series = [['2025-09-19', 4], ['2025-11-20', 6], ['2026-01-23', 5], ['2026-03-20', 7], ['2026-05-20', 5], ['2026-07-21', 3], ['2026-09-22', 5], ['2026-11-19', 17]]
  .map(([d, u], i) => ({ id: `b${i}`, periodEnd: d as string, usage: u as number, cost: null }))
const leases = [moveIn('u1', '2026-09-01'), moveIn('u2', '2026-09-01'), moveIn('u3', '2026-09-01')]

describe('period occupancy', () => {
  it('counts a unit as full only if occupied the whole period', () => {
    expect(occupancyOver('2026-09-22', '2026-11-19', leases)).toMatchObject({ fullUnits: 3, partialUnits: 0, partial: false })
  })
  it('Sep 22 bill (Jul 21 to Sep 22) is partial, not 3 of 3', () => {
    expect(occupancyOver('2026-07-21', '2026-09-22', leases)).toMatchObject({ fullUnits: 0, partialUnits: 3, partial: true })
  })
  it('unknown people stays null', () => {
    expect(occupancyOver('2026-09-22', '2026-11-19', leases).people).toBeNull()
  })
})

describe('analyzeBills', () => {
  const r = analyzeBills(series, leases, '2026-07-21')
  it('Sep 22 is partial and not comparable', () => {
    expect(r[6].reason).toBe('partial_period')
    expect(r[6].usagePerOccupiedUnit).toBeNull()
  })
  it('Nov 19 has no confirmed earlier occupancy: says so, 5.67 per unit, per person unknown', () => {
    const n = r[7]
    expect(n.reason).toBe('earlier_unconfirmed')
    expect(n.action).toMatch(/no confirmed occupancy/)
    expect(n.usagePerOccupiedUnit).toBe(5.67)
    expect(n.usagePerPerson).toBeNull()
    expect(n.overallAverage).toBe(5)
    expect(n.ratioToOverall).toBe(3.4)
  })
  it('Sep 22 does not count as same occupancy for a later 3-unit bill', () => {
    const jan = analyzeBills([...series, { id: 'j', periodEnd: '2027-01-20', usage: 17, cost: null }], leases, '2026-07-21')[8]
    expect(jan.comparableBills).toBe(1) // only Nov 19
    expect(jan.reason).toBe('thin_history')
    expect(jan.flagged).toBe(false)
  })
  it('does not call it an occupancy change when occupancy is the same', () => {
    const l = [moveIn('u1', '2020-01-01')]
    const x = analyzeBills([{ id: 'a', periodEnd: '2026-01-01', usage: 5, cost: null }, { id: 'b', periodEnd: '2026-03-01', usage: 5, cost: null }, { id: 'c', periodEnd: '2026-05-01', usage: 20, cost: null }], l, '2000-01-01')
    expect(x[2].reason).not.toBe('occupancy_change')
  })
  it('flags possible leak with 2+ same-occupancy bills and a drop', () => {
    const l = [moveIn('u1', '2020-01-01')]
    const mk = (u: number[]) => u.map((v, i) => ({ id: `${i}`, periodEnd: `2026-0${i + 1}-01`, usage: v, cost: null }))
    expect(analyzeBills(mk([5, 5, 5, 20]), l, '2000-01-01')[3]).toMatchObject({ kind: 'high', reason: 'possible_leak_or_excess' })
    expect(analyzeBills(mk([6, 6, 6, 3]), l, '2000-01-01')[3]).toMatchObject({ kind: 'low', reason: 'drop' })
  })
  it('keeps unknown usage unknown', () => {
    const x = analyzeBills([{ id: 'x', periodEnd: '2026-01-01', usage: null, cost: 5 }], leases, '2000-01-01')
    expect(x[0].usage).toBeNull(); expect(x[0].flagged).toBe(false)
  })
  it('states shared-meter limits', () => {
    expect(attributionNote('shared', ['Unit 1', 'basement'])).toMatch(/Unit 1 \+ basement/)
  })

  it('Jul 21 and earlier are occupancy unknown, not a vacancy drop', () => {
    expect(r[5].reason).toBe('occupancy_unknown')
    expect(r[5].flagged).toBe(false)
    expect(r[5].occupancy.unknown).toBe(true)
  })
  it('a known vacancy never raises a drop flag', () => {
    const mk = [8, 8, 8, 2].map((v, i) => ({ id: `${i}`, periodEnd: `2026-0${i + 1}-01`, usage: v, cost: null }))
    const x = analyzeBills(mk, [], '2025-01-01')
    expect(x[3].reason).toBe('vacant')
    expect(x[3].flagged).toBe(false)
  })
})

describe('lease boundaries are inclusive', () => {
  const lease = (u: string, s: string, e: string | null): LeaseOccupancy => ({ unitId: u, startDate: s, endDate: e, occupants: null })
  it('renewal: lease ends Aug 31, next starts Sep 1, period Aug 1 to Sep 30 is full', () => {
    const o = occupancyOver('2026-08-01', '2026-09-30', [lease('u1', '2026-01-01', '2026-08-31'), lease('u1', '2026-09-01', null)])
    expect(o).toMatchObject({ fullUnits: 1, partial: false })
  })
  it('move-in the day after the last bill is full', () => {
    expect(occupancyOver('2026-09-01', '2026-10-01', [lease('u1', '2026-09-02', null)])).toMatchObject({ fullUnits: 1, partial: false })
  })
  it('move-out the day before the bill is partial', () => {
    expect(occupancyOver('2026-09-01', '2026-10-01', [lease('u1', '2026-01-01', '2026-09-30')])).toMatchObject({ fullUnits: 0, partial: true })
  })
  it('a one-day gap between leases is partial', () => {
    const o = occupancyOver('2026-08-01', '2026-09-30', [lease('u1', '2026-01-01', '2026-08-30'), lease('u1', '2026-09-01', null)])
    expect(o.partial).toBe(true)
  })
})

describe('blank "recorded from" means unknown', () => {
  it('no date entered: every bill is occupancy unknown, none vacant, none flagged', () => {
    const x = analyzeBills(series, [], null)
    expect(x.every((b) => b.occupancy.unknown && !b.flagged && b.reason === 'occupancy_unknown')).toBe(true)
  })
  it('period start is the day after the previous bill', () => {
    // previous bill Jul 21, known from Jul 22: the Sep 22 period starts Jul 22, so it is known
    expect(occupancyOver('2026-07-21', '2026-09-22', leases, '2026-07-22').unknown).toBe(false)
    expect(occupancyOver('2026-07-21', '2026-09-22', leases, '2026-07-23').unknown).toBe(true)
  })
})

describe('only the newest bill drives the headline flag', () => {
  it('latestFlag is null when the newest bill is normal', () => {
    const rows = analyzeBills([...series, { id: 'j', periodEnd: '2027-01-20', usage: 10, cost: null }], leases, '2026-07-21')
    expect(latestFlag(rows)).toBeNull()
    expect(rows[7].flagged).toBe(true)
  })
  it('latestFlag returns the newest bill when it is flagged', () => {
    expect(latestFlag(analyzeBills(series, leases, '2026-07-21'))?.billId).toBe('b7')
  })
})

describe('fixed usage unit per utility', () => {
  it('maps water, gas and electric; unknown stays null', () => {
    expect(usageUnitFor('Water')).toBe('thousand gallons')
    expect(usageUnitFor('Gas, top floor')).toBe('therms')
    expect(usageUnitFor('Electric, 30-bill layout test')).toBe('kWh')
    expect(usageUnitFor('Trash')).toBeNull()
  })
})

describe('wording when earlier occupancy is known but different', () => {
  it('keeps "differs" only when an earlier bill had known occupancy', () => {
    const l = [moveIn('u1', '2020-01-01'), moveIn('u2', '2026-05-02')]
    const bills = [['2026-01-01', 5], ['2026-03-01', 5], ['2026-05-01', 5], ['2026-11-19', 20]].map(([d, u], i) => ({ id: `${i}`, periodEnd: d as string, usage: u as number, cost: null }))
    const x = analyzeBills(bills, l, '2000-01-01')
    expect(x[3].reason).toBe('occupancy_change')
    expect(x[3].action).toMatch(/differs/)
  })
})

describe('unit card meters', () => {
  it('building meter on every unit, shared meter only on named units, unknown scope on none', () => {
    expect(meterAppliesToUnit({ meter_scope: 'building', shared_unit_ids: null }, 'u2')).toBe(true)
    expect(meterAppliesToUnit({ meter_scope: 'shared', shared_unit_ids: ['u1', 'u3'] }, 'u1')).toBe(true)
    expect(meterAppliesToUnit({ meter_scope: 'shared', shared_unit_ids: ['u1', 'u3'] }, 'u2')).toBe(false)
    expect(meterAppliesToUnit({ meter_scope: null, shared_unit_ids: null }, 'u1')).toBe(false)
    expect(meterAppliesToUnit({ meter_scope: 'unit', shared_unit_ids: null }, 'u1')).toBe(false)
  })
})

describe('drop without a same-occupancy comparison', () => {
  const mk = (v: number[]) => v.map((u, i) => ({ id: `${i}`, periodEnd: `2026-0${i + 1}-15`, usage: u, cost: null }))
  it('earlier occupancy known but different: low flag, "occupancy differs" wording', () => {
    const l = [moveIn('u1', '2020-01-01'), moveIn('u2', '2026-03-31')]
    const x = analyzeBills(mk([10, 10, 10, 10, 3]), l, '2000-01-01')
    expect(x[4]).toMatchObject({ kind: 'low', reason: 'drop_occupancy_change' })
    expect(x[4].action).toMatch(/dropped sharply but occupancy differs/)
  })
  it('earlier occupancy not confirmed: low flag, "not explained yet" wording', () => {
    const x = analyzeBills(mk([10, 10, 10, 10, 3]), [moveIn('u1', '2026-01-01')], '2026-04-01')
    expect(x[4]).toMatchObject({ kind: 'low', reason: 'drop_unconfirmed' })
    expect(x[4].action).toMatch(/this drop is not explained yet/)
  })
})

describe('document display name', () => {
  it('uses the label, else the category, else a plain name', () => {
    expect(docDisplayName({ label: 'Nov bill', category: 'Utilities' })).toBe('Nov bill')
    expect(docDisplayName({ label: null, category: 'Utilities' })).toBe('Utilities')
    expect(docDisplayName({ label: '  ', category: '' })).toBe('Untitled document')
  })
})

describe('document read plan', () => {
  it('reads nothing in view mode when no bill has a document', () => {
    expect(docLoadPlan(false, [{ source_document_id: null }])).toEqual({ mode: 'none', ids: [] })
  })
  it('reads only the referenced documents in view mode, each id once', () => {
    expect(docLoadPlan(false, [{ source_document_id: 'a' }, { source_document_id: 'a' }, { source_document_id: null }])).toEqual({ mode: 'ids', ids: ['a'] })
  })
  it('reads the full list only when editing', () => {
    expect(docLoadPlan(true, [{ source_document_id: 'a' }]).mode).toBe('all')
  })
})
