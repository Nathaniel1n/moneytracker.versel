import * as SQLite from 'expo-sqlite';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS local_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL,
  currency TEXT NOT NULL,
  opening_balance_minor INTEGER NOT NULL,
  current_balance_minor INTEGER NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0,
  institution_code TEXT,
  institution_name TEXT,
  logo_url TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_accounts_user ON local_accounts(user_id);

CREATE TABLE IF NOT EXISTS local_categories (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category_type TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_categories_user ON local_categories(user_id);

CREATE TABLE IF NOT EXISTS local_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  group_id TEXT,
  account_id TEXT NOT NULL,
  transfer_account_id TEXT,
  category_id TEXT,
  title TEXT NOT NULL,
  notes TEXT,
  transaction_type TEXT NOT NULL,
  classification TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  reporting_currency TEXT NOT NULL,
  exchange_rate TEXT NOT NULL,
  converted_amount_minor INTEGER NOT NULL,
  exchange_rate_at TEXT NOT NULL,
  principal_minor INTEGER,
  interest_minor INTEGER,
  receipt_url TEXT,
  destination_amount_minor INTEGER,
  destination_currency TEXT,
  transfer_exchange_rate TEXT,
  recurring_rule_id TEXT,
  recurring_occurrence_date TEXT,
  occurred_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_tx_user_occurred ON local_transactions(user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS local_budgets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  limit_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_budgets_user ON local_budgets(user_id);

CREATE TABLE IF NOT EXISTS local_savings_goals (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  target_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  target_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_goals_user ON local_savings_goals(user_id);

CREATE TABLE IF NOT EXISTS local_savings_contributions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  goal_id TEXT NOT NULL,
  account_id TEXT,
  transaction_id TEXT,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  contributed_at TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_local_contrib_user ON local_savings_contributions(user_id);

CREATE TABLE IF NOT EXISTS local_recurring_rules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  category_id TEXT,
  title TEXT NOT NULL,
  notes TEXT,
  transaction_type TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'standard',
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  frequency TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  next_run_date TEXT NOT NULL,
  last_generated_for TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  reminder_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
CREATE INDEX IF NOT EXISTS idx_local_recurring_user ON local_recurring_rules(user_id);

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  base_version INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_queue_user_status ON sync_queue(user_id, status);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  local_payload_json TEXT NOT NULL,
  remote_payload_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  detected_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_conflicts_user ON sync_conflicts(user_id);

CREATE TABLE IF NOT EXISTS sync_state (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_synced_at TEXT
);
`;

async function ensurePhase9Columns(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(local_transactions)`,
  );
  const existingNames = new Set(columns.map((c) => c.name));
  if (!existingNames.has('recurring_rule_id')) {
    await db.execAsync(`ALTER TABLE local_transactions ADD COLUMN recurring_rule_id TEXT;`);
  }
  if (!existingNames.has('recurring_occurrence_date')) {
    await db.execAsync(
      `ALTER TABLE local_transactions ADD COLUMN recurring_occurrence_date TEXT;`,
    );
  }

  const accCols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(local_accounts)`);
  const existingAccCols = new Set(accCols.map((c) => c.name));
  if (!existingAccCols.has('institution_code')) {
    await db.execAsync(`ALTER TABLE local_accounts ADD COLUMN institution_code TEXT;`);
  }
  if (!existingAccCols.has('institution_name')) {
    await db.execAsync(`ALTER TABLE local_accounts ADD COLUMN institution_name TEXT;`);
  }
  if (!existingAccCols.has('logo_url')) {
    await db.execAsync(`ALTER TABLE local_accounts ADD COLUMN logo_url TEXT;`);
  }
}

/**
 * Opens and initializes the local MoneyTrack SQLite database.
 * Never stores authentication passwords or tokens.
 */
export async function getMoneyTrackDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('moneytrack.db');
      await db.execAsync(SCHEMA_SQL);
      await ensurePhase9Columns(db);
      return db;
    })();
  }
  return dbPromise;
}
