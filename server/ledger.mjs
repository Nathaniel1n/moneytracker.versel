import { newUuid, nowIso } from './security.mjs';

export const DEFAULT_CATEGORY_SEEDS = [
  { name: 'Salary', category_type: 'income', icon: 'briefcase-outline', color: '#15803D' },
  { name: 'Business', category_type: 'income', icon: 'storefront-outline', color: '#0F766E' },
  { name: 'Freelance', category_type: 'income', icon: 'laptop-outline', color: '#0369A1' },
  { name: 'Investments', category_type: 'income', icon: 'trending-up-outline', color: '#047857' },
  { name: 'Gifts', category_type: 'income', icon: 'gift-outline', color: '#7C3AED' },
  { name: 'Other income', category_type: 'income', icon: 'cash-outline', color: '#475569' },
  { name: 'Food', category_type: 'expense', icon: 'restaurant-outline', color: '#EA580C' },
  { name: 'Transport', category_type: 'expense', icon: 'car-outline', color: '#0284C7' },
  { name: 'Housing', category_type: 'expense', icon: 'home-outline', color: '#4F46E5' },
  { name: 'Utilities', category_type: 'expense', icon: 'flash-outline', color: '#CA8A04' },
  { name: 'Health', category_type: 'expense', icon: 'medkit-outline', color: '#DC2626' },
  { name: 'Education', category_type: 'expense', icon: 'school-outline', color: '#2563EB' },
  { name: 'Shopping', category_type: 'expense', icon: 'bag-handle-outline', color: '#DB2777' },
  { name: 'Entertainment', category_type: 'expense', icon: 'film-outline', color: '#9333EA' },
  { name: 'Subscriptions', category_type: 'expense', icon: 'repeat-outline', color: '#0D9488' },
  { name: 'Family', category_type: 'expense', icon: 'people-outline', color: '#059669' },
  { name: 'Travel', category_type: 'expense', icon: 'airplane-outline', color: '#0369A1' },
  {
    name: 'Other expenses',
    category_type: 'expense',
    icon: 'ellipsis-horizontal-circle-outline',
    color: '#64748B',
  },
];

/**
 * Seeds MoneyTrack's 18 default income and expense categories for a user idempotently.
 */
export function seedDefaultCategoriesForUser(db, userId) {
  const ts = nowIso();
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO categories (id, user_id, name, category_type, icon, color, is_default, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const seed of DEFAULT_CATEGORY_SEEDS) {
    stmt.run(newUuid(), userId, seed.name, seed.category_type, seed.icon, seed.color, ts, ts);
  }
}

/**
 * Deterministically recalculates an account's current_balance_minor from its
 * opening_balance_minor and all active (non-deleted) transactions in SQL.
 */
export function recalculateAccountBalance(db, accountId) {
  if (!accountId) return;
  const acc = db
    .prepare(`SELECT opening_balance_minor FROM accounts WHERE id = ?`)
    .get(accountId);
  if (!acc) return;

  const row = db
    .prepare(
      `SELECT COALESCE(
         SUM(
           CASE
             WHEN deleted_at IS NOT NULL THEN 0
             WHEN account_id = ? AND transaction_type = 'income' THEN amount_minor
             WHEN account_id = ? AND transaction_type = 'expense' THEN -amount_minor
             WHEN account_id = ? AND transaction_type = 'transfer' THEN -amount_minor
             WHEN transfer_account_id = ? AND transaction_type = 'transfer'
               THEN COALESCE(destination_amount_minor, amount_minor)
             ELSE 0
           END
         ),
         0
       ) AS net_delta
       FROM transactions
       WHERE account_id = ? OR transfer_account_id = ?`,
    )
    .get(accountId, accountId, accountId, accountId, accountId, accountId);

  const nextBalance = Number(acc.opening_balance_minor) + Number(row?.net_delta ?? 0);
  db.prepare(`UPDATE accounts SET current_balance_minor = ?, updated_at = ? WHERE id = ?`).run(
    nextBalance,
    nowIso(),
    accountId,
  );
}
