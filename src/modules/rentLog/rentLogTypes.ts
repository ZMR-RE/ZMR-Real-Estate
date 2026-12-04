export type RentStatus = 'due' | 'paid_on_time' | 'paid_in_grace' | 'partly_paid' | 'late'
export type MessageKind = 'invoice' | 'receipt' | 'late_notice'
export type MessageState = 'none' | 'drafted' | 'sent'

// Row shapes follow supabase/migrations/20261203100000_rent_log_data.sql
// (ZMRRE-82, branch zmrre-82-rent-log-data @ e064613). Numeric columns arrive
// as numbers or strings depending on the client, so logic always uses Number().
export interface RentProperty { id: string; name: string | null; address: string | null }
export interface RentUnit { id: string; property_id: string; unit_label: string; drive_folder_url: string | null }
export interface RentLease {
  id: string; unit_id: string; rent_amount: number | string | null
  start_date: string; end_date: string | null; renewal_outreach_date: string | null
  lease_url: string | null; tenants: string[]
}
export interface RentMonthRow {
  unit_id: string; period_month: string; status: RentStatus
  amount_due: number | string; amount_paid: number | string
  due_on: string; grace_end_on: string; paid_in_full_on: string | null; computed_at?: string | null
}
export interface RentPayment {
  id: string; unit_id: string; period_month: string; payer_label: string | null; method?: string | null
  amount: number | string; received_on: string; proof_drive_url: string | null; voided_at: string | null
}
export interface RentMessage {
  unit_id: string; period_month: string; kind: MessageKind
  state: MessageState; sent_on: string | null
}
export interface OwedLine { unit_id: string; period_month: string; owed: number | string }
export interface OnTime12 { unit_id: string; months_counted: number; months_on_time: number }

export interface RentLogData {
  properties: RentProperty[]; units: RentUnit[]; leases: RentLease[]
  months: RentMonthRow[]; payments: RentPayment[]; messages: RentMessage[]
  owedLines: OwedLine[]; ontime: OnTime12[]
}

export interface LeaseEnd { endDate: string; days: number; rent: number; outreach: string | null }
export interface LeaseEndItem extends LeaseEnd { propertyName: string; unitLabel: string }
export interface YearData { properties: RentProperty[]; units: RentUnit[]; leases: RentLease[]; months: RentMonthRow[] }
export interface YearRow { unit: RentUnit; dots: Dot[]; labels: string[]; rate: number | null }
export interface YearProperty { property: RentProperty; name: string; rows: YearRow[] }
export type Dot = 'g' | 'y' | 'r' | 'n' | 'o'
export interface UnitRowModel {
  unit: RentUnit; tenants: string[]; rent: number; paid: number; owed: number
  statusText: string; statusTone: 'ok' | 'part' | 'late' | 'due'; dots: Dot[]
  payments: RentPayment[]; messages: Record<MessageKind, { state: MessageState; sent_on: string | null }>
  owedLines: OwedLine[]; lease: RentLease | null; leaseEnd: LeaseEnd | null
}
export interface PropertyModel {
  property: RentProperty; name: string; rows: UnitRowModel[]
  due: number; paid: number; owed: number; allPaid: boolean
  graceEnd: string | null; receiptsReady: number; owedUnitCount: number
}
export interface RentMonthModel {
  properties: PropertyModel[]
  leaseEnds: LeaseEndItem[]
  computedAt: string | null; graceEnd: string | null; dueOn: string | null
  totals: { expected: number; collected: number; owed: number; unitsPaid: number; units: number; owedUnits: number; onTimeRate: number | null; onTimeOf: number; onTimeCounted: number }
}
