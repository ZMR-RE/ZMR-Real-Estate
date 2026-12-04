import { supabase } from '../../shared/supabaseClient'
import type { YearData, RentLease, RentLogData, RentMessage, RentMonthRow, RentPayment, RentProperty, RentUnit, OnTime12, OwedLine } from './rentLogTypes'
import { addMonths } from './rentLogLogic'

// Every Supabase call for the module. RLS scopes all rows to the account, so
// reads need no explicit account filter; reads are member-allowed (ZMRRE-82).
export async function loadRentLog(month: string): Promise<{ data: RentLogData | null; error: string | null }> {
  const from = addMonths(month, -11)
  const [props, units, leases, months, pays, msgs, owed, ontime] = await Promise.all([
    supabase.from('properties').select('id, name, address').order('name'),
    supabase.from('units').select('id, property_id, unit_label, drive_folder_url').eq('archived', false).order('unit_label'),
    supabase.from('leases').select('id, unit_id, rent_amount, start_date, end_date, renewal_outreach_date, lease_url, lease_tenants(tenants(name))').eq('archived', false).order('start_date', { ascending: false }),
    supabase.from('rent_month_status').select('unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on, paid_in_full_on, computed_at').gte('period_month', from).lte('period_month', month),
    supabase.from('rent_payments').select('id, unit_id, period_month, payer_label, method, amount, received_on, proof_drive_url, voided_at').eq('period_month', month),
    supabase.from('rent_messages').select('unit_id, period_month, kind, state, sent_on').eq('period_month', month),
    supabase.from('v_rent_owed_lines').select('unit_id, period_month, owed').lte('period_month', month),
    supabase.from('v_rent_unit_ontime_12mo').select('unit_id, months_counted, months_on_time'),
  ])
  const failed = [props, units, leases, months, pays, msgs, owed, ontime].find((r) => r.error)
  if (failed?.error) return { data: null, error: failed.error.message }
  type LeaseRow = Omit<RentLease, 'tenants'> & { lease_tenants: { tenants: { name: string } | null }[] }
  const leaseRows = ((leases.data ?? []) as unknown as LeaseRow[]).map(({ lease_tenants, ...l }) => ({
    ...l, tenants: lease_tenants.map((t) => t.tenants?.name).filter((x): x is string => !!x),
  }))
  return {
    error: null,
    data: {
      properties: (props.data ?? []) as RentProperty[], units: (units.data ?? []) as RentUnit[], leases: leaseRows,
      months: (months.data ?? []) as RentMonthRow[], payments: (pays.data ?? []) as RentPayment[],
      messages: (msgs.data ?? []) as RentMessage[], owedLines: (owed.data ?? []) as OwedLine[], ontime: (ontime.data ?? []) as OnTime12[],
    },
  }
}

// Year view: same tables as the month view, one calendar year of statuses. Reads only.
export async function loadRentYear(year: number): Promise<{ data: YearData | null; error: string | null }> {
  const [props, units, leases, months] = await Promise.all([
    supabase.from('properties').select('id, name, address').order('name'),
    supabase.from('units').select('id, property_id, unit_label, drive_folder_url').eq('archived', false).order('unit_label'),
    supabase.from('leases').select('id, unit_id, rent_amount, start_date, end_date, renewal_outreach_date, lease_url').eq('archived', false).order('start_date', { ascending: false }),
    supabase.from('rent_month_status').select('unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on, paid_in_full_on, computed_at').gte('period_month', `${year}-01-01`).lte('period_month', `${year}-12-01`),
  ])
  const failed = [props, units, leases, months].find((r) => r.error)
  if (failed?.error) return { data: null, error: failed.error.message }
  return { error: null, data: {
    properties: (props.data ?? []) as RentProperty[], units: (units.data ?? []) as RentUnit[],
    leases: ((leases.data ?? []) as unknown as Omit<RentLease, 'tenants'>[]).map((l) => ({ ...l, tenants: [] })), months: (months.data ?? []) as RentMonthRow[],
  } }
}
