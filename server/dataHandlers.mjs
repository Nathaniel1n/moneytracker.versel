import { recalculateAccountBalance } from './ledger.mjs';
import { newUuid, nowIso } from './security.mjs';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const TABLE_COLUMNS = {
  profiles: new Set([
    'id',
    'email',
    'full_name',
    'avatar_url',
    'preferred_currency',
    'theme_preference',
    'created_at',
    'updated_at',
  ]),
  groups: new Set(['id', 'name', 'owner_id', 'currency', 'created_at', 'updated_at']),
  group_members: new Set(['id', 'group_id', 'user_id', 'role', 'created_at', 'updated_at']),
  invitations: new Set([
    'id',
    'group_id',
    'invited_by',
    'invitee_email',
    'role',
    'status',
    'expires_at',
    'created_at',
    'updated_at',
  ]),
  accounts: new Set([
    'id',
    'user_id',
    'name',
    'account_type',
    'currency',
    'opening_balance_minor',
    'current_balance_minor',
    'is_archived',
    'institution_code',
    'institution_name',
    'logo_url',
    'version',
    'created_at',
    'updated_at',
  ]),
  categories: new Set([
    'id',
    'user_id',
    'name',
    'category_type',
    'icon',
    'color',
    'is_default',
    'created_at',
    'updated_at',
  ]),
  transactions: new Set([
    'id',
    'user_id',
    'group_id',
    'account_id',
    'transfer_account_id',
    'category_id',
    'title',
    'notes',
    'transaction_type',
    'classification',
    'amount_minor',
    'currency',
    'reporting_currency',
    'exchange_rate',
    'converted_amount_minor',
    'exchange_rate_at',
    'principal_minor',
    'interest_minor',
    'receipt_url',
    'destination_amount_minor',
    'destination_currency',
    'transfer_exchange_rate',
    'recurring_rule_id',
    'recurring_occurrence_date',
    'occurred_at',
    'version',
    'deleted_at',
    'created_at',
    'updated_at',
  ]),
  budgets: new Set([
    'id',
    'user_id',
    'category_id',
    'month_key',
    'limit_minor',
    'currency',
    'created_at',
    'updated_at',
  ]),
  savings_goals: new Set([
    'id',
    'user_id',
    'name',
    'target_minor',
    'currency',
    'target_date',
    'created_at',
    'updated_at',
  ]),
  savings_contributions: new Set([
    'id',
    'user_id',
    'goal_id',
    'account_id',
    'transaction_id',
    'amount_minor',
    'currency',
    'contributed_at',
    'notes',
    'created_at',
    'updated_at',
  ]),
  recurring_transactions: new Set([
    'id',
    'user_id',
    'account_id',
    'category_id',
    'title',
    'notes',
    'transaction_type',
    'classification',
    'amount_minor',
    'currency',
    'frequency',
    'start_date',
    'end_date',
    'next_run_date',
    'last_generated_for',
    'is_active',
    'reminder_enabled',
    'created_at',
    'updated_at',
  ]),
};

const BOOLEAN_COLUMNS = new Set(['is_archived', 'is_default', 'is_active', 'reminder_enabled']);

export function isGroupMember(db, groupId, userId) {
  const row = db
    .prepare(`SELECT 1 AS ok FROM group_members WHERE group_id = ? AND user_id = ?`)
    .get(groupId, userId);
  return Boolean(row);
}

export function hasGroupRole(db, groupId, userId, allowedRoles) {
  const row = db
    .prepare(`SELECT role FROM group_members WHERE group_id = ? AND user_id = ?`)
    .get(groupId, userId);
  return Boolean(row && allowedRoles.includes(row.role));
}

function assertValidTable(table) {
  if (!Object.prototype.hasOwnProperty.call(TABLE_COLUMNS, table)) {
    throw new HttpError(404, `Unknown resource table: ${table}`);
  }
}

function assertAllowedColumn(table, column) {
  assertValidTable(table);
  if (!TABLE_COLUMNS[table].has(column)) {
    throw new HttpError(400, `Invalid column "${column}" for table "${table}".`);
  }
}

function toSqlValue(column, value) {
  if (value === undefined) return null;
  if (BOOLEAN_COLUMNS.has(column)) {
    return value ? 1 : 0;
  }
  return value;
}

function formatRowOut(table, row) {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (BOOLEAN_COLUMNS.has(k)) {
      out[k] = Boolean(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function buildFilterWhere(table, filters = []) {
  const clauses = [];
  const params = [];

  for (const f of filters) {
    if (f.type === 'eq') {
      assertAllowedColumn(table, f.column);
      clauses.push(`${f.column} = ?`);
      params.push(toSqlValue(f.column, f.value));
    } else if (f.type === 'isNull') {
      assertAllowedColumn(table, f.column);
      clauses.push(`${f.column} IS NULL`);
    } else if (f.type === 'or') {
      const orParts = [];
      for (const expr of String(f.expr || '').split(',')) {
        const match = expr.trim().match(/^([a-z_]+)\.eq\.(.+)$/);
        if (!match) {
          throw new HttpError(400, `Unsupported OR filter expression: ${expr}`);
        }
        const [, col, val] = match;
        assertAllowedColumn(table, col);
        orParts.push(`${col} = ?`);
        params.push(val);
      }
      if (orParts.length > 0) {
        clauses.push(`(${orParts.join(' OR ')})`);
      }
    } else {
      throw new HttpError(400, `Unsupported filter type: ${f.type}`);
    }
  }

  return { clauses, params };
}

function buildSecuritySelectScope(table, user) {
  switch (table) {
    case 'profiles':
      return { clause: `id = ?`, params: [user.id] };
    case 'groups':
      return {
        clause: `(owner_id = ? OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = groups.id AND gm.user_id = ?))`,
        params: [user.id, user.id],
      };
    case 'group_members':
      return {
        clause: `EXISTS (SELECT 1 FROM group_members self_gm WHERE self_gm.group_id = group_members.group_id AND self_gm.user_id = ?)`,
        params: [user.id],
      };
    case 'invitations':
      return {
        clause: `(EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = invitations.group_id AND gm.user_id = ? AND gm.role IN ('owner', 'admin')) OR lower(invitee_email) = lower(?))`,
        params: [user.id, user.email],
      };
    case 'transactions':
      return {
        clause: `((group_id IS NULL AND user_id = ?) OR (group_id IS NOT NULL AND EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = transactions.group_id AND gm.user_id = ?)))`,
        params: [user.id, user.id],
      };
    default:
      return { clause: `user_id = ?`, params: [user.id] };
  }
}

export function handleSelectQuery(db, user, table, querySpec = {}) {
  assertValidTable(table);
  const scope = buildSecuritySelectScope(table, user);
  const { clauses, params } = buildFilterWhere(table, querySpec.filters);
  const allWhere = [scope.clause, ...clauses];
  const allParams = [...scope.params, ...params];
  const whereSql = allWhere.length > 0 ? `WHERE ${allWhere.join(' AND ')}` : '';

  if (querySpec.head && querySpec.count === 'exact') {
    const countRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM ${table} ${whereSql}`)
      .get(...allParams);
    return { data: null, count: Number(countRow?.cnt ?? 0) };
  }

  let orderSql = '';
  if (Array.isArray(querySpec.orders) && querySpec.orders.length > 0) {
    const parts = querySpec.orders.map((o) => {
      assertAllowedColumn(table, o.column);
      const dir = o.ascending === false ? 'DESC' : 'ASC';
      return `${o.column} ${dir}`;
    });
    orderSql = `ORDER BY ${parts.join(', ')}`;
  }

  const rows = db
    .prepare(`SELECT * FROM ${table} ${whereSql} ${orderSql}`)
    .all(...allParams)
    .map((r) => formatRowOut(table, r));

  // Support group_members relational join used by listMyGroups: select('role, groups(...)')
  if (table === 'group_members' && String(querySpec.select || '').includes('groups(')) {
    const groupStmt = db.prepare(
      `SELECT id, name, owner_id, currency, created_at, updated_at FROM groups WHERE id = ?`,
    );
    const enriched = rows.map((row) => ({
      role: row.role,
      groups: groupStmt.get(row.group_id) ?? null,
    }));
    return { data: enriched, count: enriched.length };
  }

  if (querySpec.single) {
    if (rows.length === 0) throw new HttpError(404, 'Record not found.');
    return { data: rows[0], count: 1 };
  }
  if (querySpec.maybeSingle) {
    return { data: rows[0] ?? null, count: rows.length };
  }

  return { data: rows, count: rows.length };
}

function validateAndSanitizeRowForWrite(db, user, table, rawInput, isUpdate = false) {
  const clean = {};
  for (const [k, v] of Object.entries(rawInput || {})) {
    if (!TABLE_COLUMNS[table].has(k)) continue;
    clean[k] = toSqlValue(k, v);
  }

  if (!isUpdate) {
    if (table === 'profiles') {
      clean.id = user.id;
    } else if (table === 'groups') {
      clean.owner_id = user.id;
    } else if (table !== 'group_members' && table !== 'invitations') {
      clean.user_id = user.id;
    }
  }

  if (table === 'transactions') {
    if (!isUpdate || 'account_id' in clean) {
      const account = db
        .prepare(`SELECT id, user_id FROM accounts WHERE id = ?`)
        .get(clean.account_id);
      if (!account || account.user_id !== user.id) {
        throw new HttpError(403, 'Transaction account does not belong to your user account.');
      }
    }
    if (clean.transfer_account_id) {
      const dest = db
        .prepare(`SELECT id, user_id FROM accounts WHERE id = ?`)
        .get(clean.transfer_account_id);
      if (!dest || dest.user_id !== user.id) {
        throw new HttpError(403, 'Destination transfer account does not belong to your user account.');
      }
    }
    if (clean.group_id && !isGroupMember(db, clean.group_id, user.id)) {
      throw new HttpError(403, 'You are not a member of the selected group.');
    }
  }

  return clean;
}

export function handleInsertOrUpsert(db, user, table, payload, options = {}) {
  assertValidTable(table);
  const rowsInput = Array.isArray(payload) ? payload : [payload];
  const ts = nowIso();
  const insertedIds = [];

  for (const item of rowsInput) {
    const clean = validateAndSanitizeRowForWrite(db, user, table, item, false);
    const id = clean.id || newUuid();
    clean.id = id;
    clean.created_at = clean.created_at || ts;
    clean.updated_at = ts;

    if (table === 'accounts' && clean.opening_balance_minor !== undefined && clean.current_balance_minor === undefined) {
      clean.current_balance_minor = clean.opening_balance_minor;
    }

    if (options.upsert) {
      // Check ownership of existing row by ID if present
      const existingById = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      if (existingById) {
        assertWritePermission(db, user, table, existingById);
      }

      if (table === 'categories' && options.ignoreDuplicates) {
        const cols = Object.keys(clean);
        const placeholders = cols.map(() => '?').join(', ');
        db.prepare(
          `INSERT OR IGNORE INTO categories (${cols.join(', ')}) VALUES (${placeholders})`,
        ).run(...cols.map((c) => clean[c]));
        insertedIds.push(id);
        continue;
      }

      if (table === 'budgets' && options.onConflict === 'user_id,category_id,month_key') {
        const existingBudget = db
          .prepare(
            `SELECT id FROM budgets WHERE user_id = ? AND category_id = ? AND month_key = ?`,
          )
          .get(user.id, clean.category_id, clean.month_key);
        if (existingBudget) {
          db.prepare(
            `UPDATE budgets SET limit_minor = ?, currency = ?, updated_at = ? WHERE id = ?`,
          ).run(clean.limit_minor, clean.currency, ts, existingBudget.id);
          insertedIds.push(existingBudget.id);
          continue;
        }
      }

      const cols = Object.keys(clean);
      const placeholders = cols.map(() => '?').join(', ');
      const updateCols = cols.filter((c) => c !== 'id' && c !== 'created_at' && c !== 'user_id');
      const updates = updateCols.map((c) => `${c} = excluded.${c}`).join(', ');
      db.prepare(
        `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})
         ON CONFLICT(id) DO UPDATE SET ${updates}`,
      ).run(...cols.map((c) => clean[c]));
    } else {
      const cols = Object.keys(clean);
      const placeholders = cols.map(() => '?').join(', ');
      db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(
        ...cols.map((c) => clean[c]),
      );
    }

    if (table === 'groups') {
      db.prepare(
        `INSERT OR IGNORE INTO group_members (id, group_id, user_id, role, created_at, updated_at)
         VALUES (?, ?, ?, 'owner', ?, ?)`,
      ).run(newUuid(), id, user.id, ts, ts);
    }

    if (table === 'accounts') {
      recalculateAccountBalance(db, id);
    }

    if (table === 'transactions') {
      recalculateAccountBalance(db, clean.account_id);
      if (clean.transfer_account_id) {
        recalculateAccountBalance(db, clean.transfer_account_id);
      }
    }

    insertedIds.push(id);
  }

  if (!options.returning) {
    return { data: null };
  }

  const outRows = insertedIds
    .map((id) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id))
    .filter(Boolean)
    .map((r) => formatRowOut(table, r));

  if (options.single) {
    return { data: outRows[0] ?? null };
  }
  return { data: Array.isArray(payload) ? outRows : (outRows[0] ?? null) };
}

function assertWritePermission(db, user, table, row) {
  switch (table) {
    case 'profiles':
      if (row.id !== user.id) throw new HttpError(403, 'Cannot access another user profile.');
      return;
    case 'groups':
      if (row.owner_id !== user.id) throw new HttpError(403, 'Only group owner can modify group.');
      return;
    case 'group_members':
      if (!hasGroupRole(db, row.group_id, user.id, ['owner'])) {
        throw new HttpError(403, 'Only the group owner can manage member roles.');
      }
      return;
    case 'invitations':
      if (!hasGroupRole(db, row.group_id, user.id, ['owner', 'admin'])) {
        throw new HttpError(403, 'Only group owners or admins can manage invitations.');
      }
      return;
    case 'transactions':
      if (row.group_id) {
        const canModify =
          (row.user_id === user.id && isGroupMember(db, row.group_id, user.id)) ||
          hasGroupRole(db, row.group_id, user.id, ['owner', 'admin']);
        if (!canModify) throw new HttpError(403, 'Not authorized to modify this group transaction.');
      } else if (row.user_id !== user.id) {
        throw new HttpError(403, 'Cannot modify another user transaction.');
      }
      return;
    default:
      if (row.user_id !== user.id) throw new HttpError(403, 'Cannot modify another user record.');
  }
}

export function handleUpdateQuery(db, user, table, patch, querySpec = {}) {
  assertValidTable(table);
  const { clauses, params } = buildFilterWhere(table, querySpec.filters);
  const scope = buildSecuritySelectScope(table, user);
  const whereSql = `WHERE ${[scope.clause, ...clauses].join(' AND ')}`;
  const targetRows = db.prepare(`SELECT * FROM ${table} ${whereSql}`).all(...scope.params, ...params);

  if (targetRows.length === 0) {
    if (querySpec.single) throw new HttpError(404, 'Record not found or not authorized.');
    return { data: null };
  }

  for (const row of targetRows) {
    assertWritePermission(db, user, table, row);
  }

  const clean = validateAndSanitizeRowForWrite(db, user, table, patch, true);
  delete clean.id;
  delete clean.user_id;
  clean.updated_at = nowIso();

  const keys = Object.keys(clean);
  const setSql = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => clean[k]);

  const updateStmt = db.prepare(`UPDATE ${table} SET ${setSql} WHERE id = ?`);
  const affectedAccounts = new Set();

  for (const row of targetRows) {
    updateStmt.run(...values, row.id);
    if (table === 'accounts' && 'opening_balance_minor' in clean) {
      recalculateAccountBalance(db, row.id);
    }

    if (table === 'transactions') {
      affectedAccounts.add(row.account_id);
      if (row.transfer_account_id) affectedAccounts.add(row.transfer_account_id);
      if (clean.account_id) affectedAccounts.add(clean.account_id);
      if (clean.transfer_account_id) affectedAccounts.add(clean.transfer_account_id);
    }
  }

  for (const accId of affectedAccounts) {
    recalculateAccountBalance(db, accId);
  }

  if (!querySpec.returning) {
    return { data: null };
  }

  const updated = targetRows
    .map((r) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(r.id))
    .filter(Boolean)
    .map((r) => formatRowOut(table, r));

  return { data: querySpec.single ? updated[0] : updated };
}

export function handleDeleteQuery(db, user, table, querySpec = {}) {
  assertValidTable(table);
  const { clauses, params } = buildFilterWhere(table, querySpec.filters);
  const scope = buildSecuritySelectScope(table, user);
  const whereSql = `WHERE ${[scope.clause, ...clauses].join(' AND ')}`;
  const targetRows = db.prepare(`SELECT * FROM ${table} ${whereSql}`).all(...scope.params, ...params);

  for (const row of targetRows) {
    if (table === 'group_members') {
      const canRemove =
        hasGroupRole(db, row.group_id, user.id, ['owner']) ||
        (row.user_id === user.id && row.role !== 'owner');
      if (!canRemove) {
        throw new HttpError(403, 'Not authorized to remove this group member.');
      }
    } else {
      assertWritePermission(db, user, table, row);
    }
  }

  const delStmt = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
  const affectedAccounts = new Set();

  for (const row of targetRows) {
    if (table === 'transactions') {
      affectedAccounts.add(row.account_id);
      if (row.transfer_account_id) affectedAccounts.add(row.transfer_account_id);
    }
    delStmt.run(row.id);
  }

  for (const accId of affectedAccounts) {
    recalculateAccountBalance(db, accId);
  }

  return { data: null };
}
