import { supabase } from '../../shared/supabaseClient'
import { listDocuments } from '../documents/documentsQueries'
import type { LeaseOccupancy, MeterScope } from './utilityUsageLogic'

export interface UtilityBillRow {
  id: string
  utility_record_id: string
  period_end: string
  usage: number | null
  usage_unit: string | null
  cost: number | null
  source_document_id: string | null
  archived: boolean
}

export interface BillInput {
  period_end: string
  usage: number | null
  usage_unit: string | null
  cost: number | null
  source_document_id: string | null
}

export interface MeterSettings {
  meter_scope: MeterScope | null
  occupancy_known_from: string | null
  meter_note: string | null
  shared_unit_ids: string[] | null
}

const BILL_COLUMNS = 'id, utility_record_id, period_end, usage, usage_unit, cost, source_document_id, archived'

export async function listBills(accountId: string, utilityRecordId: string) {
  return supabase
    .from('utility_bills')
    .select(BILL_COLUMNS)
    .eq('account_id', accountId)
    .eq('utility_record_id', utilityRecordId)
    .order('period_end')
    .returns<UtilityBillRow[]>()
}

export async function createBill(accountId: string, propertyId: string, utilityRecordId: string, input: BillInput) {
  return supabase
    .from('utility_bills')
    .insert({ account_id: accountId, property_id: propertyId, utility_record_id: utilityRecordId, ...input })
    .select(BILL_COLUMNS)
    .single()
}

// Soft archive only (CLAUDE.md data safety): a mistaken bill is archived, never hard-deleted.
export async function archiveBill(id: string) {
  return supabase.from('utility_bills').update({ archived: true }).eq('id', id)
}

// Restore undoes Archive: the bill is never deleted.
export async function restoreBill(id: string) {
  return supabase.from('utility_bills').update({ archived: false }).eq('id', id)
}

export async function getMeterSettings(utilityRecordId: string) {
  return supabase
    .from('utility_records')
    .select('meter_scope, occupancy_known_from, meter_note, shared_unit_ids')
    .eq('id', utilityRecordId)
    .single<MeterSettings>()
}

export async function saveMeterSettings(utilityRecordId: string, input: MeterSettings) {
  return supabase.from('utility_records').update(input).eq('id', utilityRecordId)
}

interface LeaseRow {
  unit_id: string
  start_date: string
  end_date: string | null
  occupant_count: number | null
}

export async function listLeaseOccupancy(accountId: string, propertyId: string): Promise<{ data: LeaseOccupancy[]; error: { message: string } | null }> {
  const { data, error } = await supabase
    .from('leases')
    .select('unit_id, start_date, end_date, occupant_count')
    .eq('account_id', accountId)
    .eq('property_id', propertyId)
    .eq('archived', false)
    .returns<LeaseRow[]>()
  if (error) return { data: [], error }
  const rows = (data ?? []).map((l) => ({ unitId: l.unit_id, startDate: l.start_date, endDate: l.end_date, occupants: l.occupant_count }))
  return { data: rows, error: null }
}

export interface UnitOption { id: string; unit_label: string }
export async function listUnitOptions(accountId: string, propertyId: string): Promise<{ data: UnitOption[]; error: { message: string } | null }> {
  const { data, error } = await supabase.from('units').select('id, unit_label').eq('account_id', accountId).eq('property_id', propertyId).eq('archived', false).order('unit_label').returns<UnitOption[]>()
  return { data: data ?? [], error }
}
export async function countUnits(accountId: string, propertyId: string) {
  const { count } = await supabase.from('units').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('property_id', propertyId).eq('archived', false)
  return count ?? 0
}

export interface DocOption { id: string; label: string | null; category: string; link_url: string | null; storage_path: string | null }
export async function listDocOptionsByIds(accountId: string, propertyId: string, ids: string[]): Promise<{ data: DocOption[]; error: { message: string } | null }> {
  const { data, error } = await supabase.from('documents').select('id, label, category, link_url, storage_path').eq('account_id', accountId).eq('property_id', propertyId).in('id', ids).returns<DocOption[]>()
  return { data: data ?? [], error }
}

export async function listDocOptions(accountId: string, propertyId: string): Promise<{ data: DocOption[]; error: { message: string } | null }> {
  // listDocuments pages through every row, so a bill's document is never missing because it is old.
  const { data, error } = await listDocuments(accountId, propertyId)
  const rows = (data ?? []).map((d) => ({ id: d.id, label: d.label, category: d.category, link_url: d.link_url, storage_path: d.storage_path }))
  return { data: rows as DocOption[], error: error ? { message: error.message } : null }
}
