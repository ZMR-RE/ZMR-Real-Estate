import {
  listLlcFinancialAccounts,
  listPropertyFinancialAccounts,
  type FinancialAccount,
} from './financialAccountsQueries'

// ZMRRE-20 — a financial-accounts read has exactly one of three honest
// outcomes. An unset scope is NOT an error and NOT an empty success: it
// means "no owner/entity to look up", and must never reach the database
// (an undefined id was serialised as `llc_id=eq.undefined`, an invalid
// uuid, which PostgREST rejects with HTTP 400).
export type FinancialAccountsReadResult =
  | { status: 'unset' }
  | { status: 'ok'; accounts: FinancialAccount[] }
  | { status: 'error'; message: string }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

// Exactly one of propertyId / llcId selects the scope (matches the DB's
// scope check constraint); a property wins if both are somehow passed,
// as before. Empty/undefined/null for both = unset.
export async function readScopedFinancialAccounts(
  accountId: string,
  propertyId?: string | null,
  llcId?: string | null,
): Promise<FinancialAccountsReadResult> {
  const scopeId = propertyId || llcId
  if (!scopeId) return { status: 'unset' }

  if (!isValidUuid(accountId) || !isValidUuid(scopeId)) {
    return { status: 'error', message: 'Financial accounts could not be loaded: invalid account or scope id.' }
  }

  const { data, error } = propertyId
    ? await listPropertyFinancialAccounts(accountId, propertyId)
    : await listLlcFinancialAccounts(accountId, llcId as string)

  // A read error is never collapsed into an empty list, even if the
  // client also returned null/empty data.
  if (error) return { status: 'error', message: error.message }
  return { status: 'ok', accounts: data ?? [] }
}
