/**
 * Plaid Integration — read accounts, transactions; transfer money.
 *
 * Financial actuation is the highest-risk feature in ALREADY. One wrong
 * move costs real money and trust. This file is intentionally conservative:
 *
 *   - Every transfer requires explicit YELLOW or RED approval
 *   - Daily + per-transfer limits enforced by transfers.ts
 *   - Full audit log in auditLog.ts (append-only, hash-chained)
 *   - No implicit retry — failed transfers stay failed until user reviews
 *
 * Plaid product scopes we use:
 *   - Auth: verify account + routing numbers
 *   - Transactions: read spending patterns for negotiation signals
 *   - Transfer: move money between the user's own accounts (ACH)
 *   - Identity: KYC/AML verification before any transfer is allowed
 *
 * For third-party payments (paying bills to external merchants), we
 * recommend partnering with Dwolla or Modern Treasury instead — Plaid
 * Transfer is primarily for moving money between the user's own accounts.
 */

import { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode, LinkTokenCreateRequest, AccountsGetResponse, TransactionsSyncResponse, TransferCreateResponse, TransferCreateRequest, TransferType, TransferNetwork, ACHClass } from 'plaid';

let _client: PlaidApi | null = null;

function getPlaidClient(): PlaidApi | null {
  if (_client) return _client;

  const clientId = process.env.PLAID_CLIENT_ID;
  const secret = process.env.PLAID_SECRET;
  const env = (process.env.PLAID_ENV || 'sandbox').toLowerCase();

  if (!clientId || !secret) return null;

  const configuration = new Configuration({
    basePath: PlaidEnvironments[env as keyof typeof PlaidEnvironments] || PlaidEnvironments.sandbox,
    baseOptions: {
      headers: {
        'PLAID-CLIENT-ID': clientId,
        'PLAID-SECRET': secret,
        'Plaid-Version': '2020-09-14',
      },
    },
  });

  _client = new PlaidApi(configuration);
  return _client;
}

export function isPlaidConfigured(): boolean {
  return getPlaidClient() !== null;
}

// ─── Link token (starts the frontend Plaid Link flow) ──────

export async function createLinkToken(userId: string): Promise<string> {
  const client = getPlaidClient();
  if (!client) throw new Error('Plaid not configured');

  const request: LinkTokenCreateRequest = {
    user: { client_user_id: userId },
    client_name: 'ALREADY',
    products: [Products.Auth, Products.Transactions, Products.Identity],
    country_codes: [CountryCode.Us],
    language: 'en',
    webhook: process.env.PLAID_WEBHOOK_URL,
  };

  const res = await client.linkTokenCreate(request);
  return res.data.link_token;
}

export async function exchangePublicToken(publicToken: string): Promise<{
  accessToken: string;
  itemId: string;
}> {
  const client = getPlaidClient();
  if (!client) throw new Error('Plaid not configured');

  const res = await client.itemPublicTokenExchange({ public_token: publicToken });
  return { accessToken: res.data.access_token, itemId: res.data.item_id };
}

// ─── Accounts ──────────────────────────────────────────────

export async function getAccounts(accessToken: string): Promise<AccountsGetResponse['accounts']> {
  const client = getPlaidClient();
  if (!client) throw new Error('Plaid not configured');

  const res = await client.accountsGet({ access_token: accessToken });
  return res.data.accounts;
}

// ─── Transactions ──────────────────────────────────────────

export interface TransactionsSyncResult {
  added: TransactionsSyncResponse['added'];
  modified: TransactionsSyncResponse['modified'];
  removed: TransactionsSyncResponse['removed'];
  nextCursor: string;
  hasMore: boolean;
}

export async function syncTransactions(
  accessToken: string,
  cursor?: string
): Promise<TransactionsSyncResult> {
  const client = getPlaidClient();
  if (!client) throw new Error('Plaid not configured');

  const res = await client.transactionsSync({
    access_token: accessToken,
    cursor,
  });

  return {
    added: res.data.added,
    modified: res.data.modified,
    removed: res.data.removed,
    nextCursor: res.data.next_cursor,
    hasMore: res.data.has_more,
  };
}

// ─── Transfers (ACH between user's own accounts) ───────────
// Requires Plaid Transfer product + prior transfer_authorization step.
// This is separate from bill-pay (which uses Dwolla/Modern Treasury).

export interface CreateTransferInput {
  accessToken: string;
  accountId: string;                  // Plaid account ID
  type: 'debit' | 'credit';
  amount: string;                     // decimal string, e.g. "25.00"
  description: string;                // <= 15 chars, shown on statement
  userName: string;                   // legal name matching the account
  achClass?: 'ppd' | 'ccd' | 'web';   // default 'ppd'
  authorizationId: string;            // from prior transferAuthorizationCreate
}

export async function createTransfer(
  input: CreateTransferInput
): Promise<TransferCreateResponse['transfer']> {
  const client = getPlaidClient();
  if (!client) throw new Error('Plaid not configured');

  const request: TransferCreateRequest = {
    access_token: input.accessToken,
    account_id: input.accountId,
    authorization_id: input.authorizationId,
    type: input.type === 'debit' ? TransferType.Debit : TransferType.Credit,
    network: TransferNetwork.Ach,
    amount: input.amount,
    description: input.description.substring(0, 15),
    ach_class: (input.achClass === 'ccd' ? ACHClass.Ccd : input.achClass === 'web' ? ACHClass.Web : ACHClass.Ppd),
    user: { legal_name: input.userName },
  };

  const res = await client.transferCreate(request);
  return res.data.transfer;
}
