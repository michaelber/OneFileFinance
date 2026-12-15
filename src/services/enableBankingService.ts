import * as jose from 'jose';
import { db } from '../db';
import { decryptData } from '../lib/crypto';
import { differenceInDays, parseISO } from 'date-fns';
import { categorizeDescription } from '../lib/categorization';

export const API_ORIGIN = "https://api.enablebanking.com";
export const DEFAULT_BANK_SYNC_LOOKBACK_DAYS = 180;
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';

export async function getEnableBankingCredentials(sessionPassword?: string | null) {
  const appIdObj = await db.settings.get('enableBanking_appId');
  const privateKeyObj = await db.settings.get('enableBanking_privateKey');

  if (!appIdObj?.value || !privateKeyObj?.value) {
    throw new Error('Banking API credentials not configured');
  }

  let privateKey = privateKeyObj.value;
  if (privateKey.startsWith('OFF_ENC::')) {
    if (!sessionPassword) {
      throw new Error('App is locked or password not provided to decrypt private key');
    }
    privateKey = await decryptData(privateKey, sessionPassword);
  }

  return {
    applicationId: appIdObj.value,
    privateKey
  };
}

export async function generateEnableBankingJWT(sessionPassword?: string | null): Promise<string> {
  const { applicationId, privateKey } = await getEnableBankingCredentials(sessionPassword);

  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + 3600;

  // Import the PKCS8 PEM private key
  const key = await jose.importPKCS8(privateKey, 'RS256');

  const jwt = await new jose.SignJWT({
    iss: 'enablebanking.com',
    aud: 'api.enablebanking.com',
    iat,
    exp,
  })
    .setProtectedHeader({ alg: 'RS256', kid: applicationId })
    .sign(key);

  return jwt;
}

export async function fetchWithAuth(
  endpoint: string,
  options: RequestInit = {},
  sessionPassword?: string | null
) {
  const jwt = await generateEnableBankingJWT(sessionPassword);

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${jwt}`);

  if (!headers.has('Content-Type') && options.method && options.method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  const plainHeaders: Record<string, string> = {};
  headers.forEach((value, key) => {
    plainHeaders[key] = value;
  });

  let response;
  try {
    response = await tauriFetch(`${API_ORIGIN}${endpoint}`, {
      ...options,
      headers: plainHeaders
    });
  } catch (e: any) {
    const errorMsg = typeof e === 'string' ? e : e?.message || String(e);
    throw new Error(`Network Error: ${errorMsg}`);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => 'No response body');
    let extraContext = '';
    if (response.status === 401 && text.includes('CLOSED_SESSION')) {
      extraContext = ' (The bank authorization session has expired or was revoked. Please reconnect your bank account.)';
    }
    throw new Error(`EnableBanking API Error ${response.status}: ${text}${extraContext}`);
  }

  return response.json();
}

export interface ASPSP {
  name: string;
  country: string;
  id?: string;
  logo?: string;
  maximum_consent_validity?: number; // max consent validity in seconds, reported by the ASPSP
}

export interface ApplicationDetails {
  application_id: string;
  redirect_urls: string[];
}

export async function getApplicationDetails(sessionPassword?: string | null): Promise<ApplicationDetails> {
  return fetchWithAuth('/application', {}, sessionPassword);
}

export async function getASPSPs(sessionPassword?: string | null): Promise<{ aspsps: ASPSP[] }> {
  return fetchWithAuth('/aspsps', {}, sessionPassword);
}

export async function startAuthFlow(
  aspspName: string,
  aspspCountry: string,
  redirectUrl: string,
  sessionPassword?: string | null,
  maxConsentValidity?: number // max consent validity in seconds, from ASPSP metadata
): Promise<{ url: string }> {
  // We generate a random UUID for the state
  const state = crypto.randomUUID();
  // Use the bank's reported maximum, or fall back to 90 days (safe PSD2 baseline)
  const DEFAULT_VALIDITY_SECONDS = 90 * 24 * 60 * 60; // 90 days in seconds
  const validitySeconds = maxConsentValidity ?? DEFAULT_VALIDITY_SECONDS;
  const valid_until = new Date(Date.now() + validitySeconds * 1000).toISOString();

  const body = {
    access: { valid_until },
    aspsp: { name: aspspName, country: aspspCountry },
    state,
    redirect_url: redirectUrl,
    psu_type: "personal",
  };

  return fetchWithAuth('/auth', {
    method: 'POST',
    body: JSON.stringify(body)
  }, sessionPassword);
}

export async function createSession(code: string, sessionPassword?: string | null): Promise<any> {
  return fetchWithAuth('/sessions', {
    method: 'POST',
    body: JSON.stringify({ code })
  }, sessionPassword);
}

export async function getAccounts(sessionPassword?: string | null): Promise<any> {
  // Accounts are usually returned in the session response or retrieved via /accounts
  return fetchWithAuth('/accounts', {}, sessionPassword);
}

export async function getTransactions(
  accountId: string,
  dateFrom: string,
  continuationKey?: string,
  sessionPassword?: string | null
): Promise<{ transactions: any[], continuation_key?: string }> {
  let url = `/accounts/${accountId}/transactions?date_from=${encodeURIComponent(dateFrom)}`;
  if (continuationKey) {
    url += `&continuation_key=${encodeURIComponent(continuationKey)}`;
  }

  const headers = {
    'psu-ip-address': '127.0.0.1', // Local app
    'psu-user-agent': navigator.userAgent || 'OneFileFinance',
  };

  return fetchWithAuth(url, { headers }, sessionPassword);
}

export interface EnableBankingBalance {
  balance_amount?: {
    amount?: string;
    currency?: string;
  };
  balance_type?: string;
}

export async function getAccountBalances(
  accountId: string,
  sessionPassword?: string | null
): Promise<{ balances?: EnableBankingBalance[] }> {
  const headers = {
    'psu-ip-address': '127.0.0.1',
    'psu-user-agent': navigator.userAgent || 'OneFileFinance',
  };

  return fetchWithAuth(`/accounts/${accountId}/balances`, { headers }, sessionPassword);
}

const PREFERRED_BALANCE_TYPES = ['CLBD', 'ITBD', 'ITAV', 'OPBD', 'XPCD'];

/**
 * Extracts a numeric balance from EnableBanking's `balances` array,
 * preferring Closing Booked (`CLBD`) or Interim Available/Booked (`ITBD`/`ITAV`).
 */
export function extractPreferredBalance(balances?: EnableBankingBalance[]): number | undefined {
  if (!Array.isArray(balances) || balances.length === 0) return undefined;

  const parseBal = (b: EnableBankingBalance): number | undefined => {
    const raw = b.balance_amount?.amount;
    if (raw === undefined || raw === null || raw === '') return undefined;
    const num = parseFloat(raw);
    return Number.isFinite(num) ? num : undefined;
  };

  for (const preferredType of PREFERRED_BALANCE_TYPES) {
    const match = balances.find(b => b.balance_type === preferredType);
    if (match) {
      const val = parseBal(match);
      if (val !== undefined) return val;
    }
  }

  for (const b of balances) {
    const val = parseBal(b);
    if (val !== undefined) return val;
  }

  return undefined;
}

export interface AnalyzedTransaction {
  status: 'WOULD_INSERT' | 'DUPLICATE';
  duplicateReason?: string;
  mapped: {
    account_id: number;
    date: string;
    description: string;
    amount: number;
    category_id: number | undefined;
    external_id: string | undefined;
    updated_at: number;
  };
  raw: any;
}

export interface AnalysisResult {
  total: number;
  would_insert: number;
  duplicates: number;
  results: AnalyzedTransaction[];
}

/**
 * Maps raw EnableBanking API transactions and checks each one against existing
 * DB transactions for duplicates. Does NOT write to the database.
 * Used by syncBankTransactions (for the actual sync) and the debug dry-run panel.
 */
export async function analyzeBankTransactions(
  rawTransactions: any[],
  accountId?: number
): Promise<AnalysisResult> {
  const existingTransactions = typeof accountId === 'number'
    ? await db.transactions.where('account_id').equals(accountId).toArray()
    : await db.transactions.toArray();
  const categoryRules = await db.category_rules.orderBy('priority').toArray();

  const categorize = (desc: string): number | undefined => categorizeDescription(desc, categoryRules);

  const results: AnalyzedTransaction[] = [];

  for (const t of rawTransactions) {
    const parsedRaw = parseFloat(t.transaction_amount?.amount ?? '0');
    const rawAmount = isNaN(parsedRaw) ? 0 : parsedRaw;
    const amount = t.credit_debit_indicator === 'CRDT' ? Math.abs(rawAmount) : -Math.abs(rawAmount);
    const date = t.booking_date || t.value_date || new Date().toISOString().split('T')[0];

    // Counterpart name: creditor for outgoing, debtor for incoming
    const counterpartObj = amount < 0 ? t.creditor : t.debtor;
    let counterpart = counterpartObj?.name || t.creditor?.name || t.debtor?.name || '';

    let remittance = '';
    if (Array.isArray(t.remittance_information)) {
      remittance = t.remittance_information.join(' ');
    } else if (typeof t.remittance_information === 'string') {
      remittance = t.remittance_information;
    }

    const description = [counterpart, remittance].filter(Boolean).join(' - ') || 'Unknown';
    const extId: string | undefined = t.transaction_id || t.entry_reference || undefined;

    // Dedup: prefer external_id match, fall back to fuzzy (amount + description + ±3 days)
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    if (extId) {
      const match = existingTransactions.find(tx => tx.external_id === extId && tx.amount === amount);
      if (match) {
        isDuplicate = true;
        duplicateReason = `external_id match (db id=${match.id})`;
      }
    }

    if (!isDuplicate) {
      const match = existingTransactions.find(tx => {
        if (tx.amount !== amount) return false;
        if ((tx.description || '').trim().toLowerCase() !== description.trim().toLowerCase()) return false;
        try {
          return Math.abs(differenceInDays(parseISO(tx.date), parseISO(date))) <= 3;
        } catch {
          return false;
        }
      });
      if (match) {
        isDuplicate = true;
        duplicateReason = `fuzzy match (db id=${match.id})`;
      }
    }

    // Also check against other transactions already queued in this batch
    if (!isDuplicate && extId) {
      const batchMatch = results.find(r => r.status === 'WOULD_INSERT' && r.mapped.external_id === extId && r.mapped.amount === amount);
      if (batchMatch) {
        isDuplicate = true;
        duplicateReason = `duplicate external_id within same batch`;
      }
    }

    results.push({
      status: isDuplicate ? 'DUPLICATE' : 'WOULD_INSERT',
      duplicateReason,
      mapped: {
        account_id: accountId ?? 0,
        date,
        description,
        amount,
        category_id: categorize(description),
        external_id: extId,
        updated_at: Date.now(),
      },
      raw: t,
    });
  }

  return {
    total: results.length,
    would_insert: results.filter(r => r.status === 'WOULD_INSERT').length,
    duplicates: results.filter(r => r.status === 'DUPLICATE').length,
    results,
  };
}

/**
 * Fetches transactions for a linked bank account, deduplicates against existing
 * DB transactions, auto-categorizes, and bulk-inserts new ones.
 * Returns the IDs of newly inserted transactions.
 */
export async function syncBankTransactions(
  accountId: number,
  ebAccountUid: string,
  dateFrom: string,
  sessionPassword?: string | null
): Promise<number[]> {
  // 1. Fetch all pages of transactions
  let allTransactions: any[] = [];
  let continuationKey: string | undefined;
  do {
    const txData = await getTransactions(ebAccountUid, dateFrom, continuationKey, sessionPassword);
    if (txData.transactions) allTransactions.push(...txData.transactions);
    continuationKey = txData.continuation_key;
  } while (continuationKey);

  // 2. Analyze (map + dedup + categorize) without writing to DB
  const { results } = await analyzeBankTransactions(allTransactions, accountId);

  // 3. Bulk insert the non-duplicate records
  const importedIds: number[] = [];
  await db.transaction('rw', db.transactions, async () => {
    for (const r of results) {
      if (r.status === 'WOULD_INSERT') {
        const id = await db.transactions.add(r.mapped);
        importedIds.push(id as number);
      }
    }
  });

  return importedIds;
}

/**
 * Determines the `date_from` query parameter from the account's latest valid transaction date,
 * falling back to `fallbackDays` ago (default 180 days).
 */
export async function getBankSyncStartDate(
  accountId: number,
  fallbackDays: number = DEFAULT_BANK_SYNC_LOOKBACK_DAYS
): Promise<string> {
  const fallbackDate = new Date(Date.now() - fallbackDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const txs = await db.transactions.where('account_id').equals(accountId).sortBy('date');
  const validTxs = txs.filter(t => typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t.date));
  return validTxs.length > 0 ? validTxs[validTxs.length - 1].date.substring(0, 10) : fallbackDate;
}

/**
 * Syncs a linked bank account starting from its latest booked transaction date
 * (or `DEFAULT_BANK_SYNC_LOOKBACK_DAYS` ago if empty), fetches the bank balance if available,
 * and records `eb_last_synced_at` / `eb_balance`.
 */
export async function syncAccountFromLatestTx(
  accountId: number,
  ebAccountUid: string,
  sessionPassword?: string | null
): Promise<number[]> {
  const dateFrom = await getBankSyncStartDate(accountId);
  const importedIds = await syncBankTransactions(accountId, ebAccountUid, dateFrom, sessionPassword);

  let ebBalance: number | undefined;
  try {
    const balData = await getAccountBalances(ebAccountUid, sessionPassword);
    ebBalance = extractPreferredBalance(balData?.balances);
  } catch (err) {
    console.warn('Could not fetch EnableBanking balance for account', accountId, err);
  }

  const now = Date.now();
  await db.accounts.update(accountId, {
    eb_last_synced_at: now,
    ...(ebBalance !== undefined ? { eb_balance: ebBalance, eb_balance_updated_at: now } : {}),
    updated_at: now,
  });
  return importedIds;
}

export interface SyncAllBanksResult {
  importedIds: number[];
  syncedAccountCount: number;
  failedAccounts: { accountId: number; accountName: string; error: string }[];
}

/**
 * Syncs all non-archived accounts that have a linked EnableBanking `eb_account_id`.
 */
export async function syncAllLinkedBanks(sessionPassword?: string | null): Promise<SyncAllBanksResult> {
  const accounts = await db.accounts.toArray();
  const linkedAccounts = accounts.filter(a => !a.is_archived && a.id !== undefined && Boolean(a.eb_account_id));

  const importedIds: number[] = [];
  const failedAccounts: SyncAllBanksResult['failedAccounts'] = [];
  let syncedAccountCount = 0;

  for (const acc of linkedAccounts) {
    try {
      const ids = await syncAccountFromLatestTx(acc.id!, acc.eb_account_id!, sessionPassword);
      importedIds.push(...ids);
      syncedAccountCount++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      failedAccounts.push({
        accountId: acc.id!,
        accountName: acc.name,
        error: msg,
      });
    }
  }

  return { importedIds, syncedAccountCount, failedAccounts };
}
