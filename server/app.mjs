import http from 'node:http';

import {
  HttpError,
  handleDeleteQuery,
  handleInsertOrUpsert,
  handleSelectQuery,
  handleUpdateQuery,
} from './dataHandlers.mjs';
import { withTransaction } from './db.mjs';
import { seedDefaultCategoriesForUser } from './ledger.mjs';
import { handleRpcCall } from './rpcHandlers.mjs';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  isValidPasswordStrength,
  newUuid,
  nowIso,
  resetExpiryIso,
  sessionExpiryIso,
  verifyPassword,
} from './security.mjs';

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > 2 * 1024 * 1024) {
      throw new HttpError(413, 'Request body too large.');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON request body.');
  }
}

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function authenticateRequest(db, req) {
  const rawToken = getBearerToken(req);
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash);

  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }

  return {
    rawToken,
    tokenHash,
    user: {
      id: row.id,
      email: row.email,
      created_at: row.created_at,
    },
  };
}

function buildSessionPayload(db, user, rawToken, expiresAt) {
  const profile = db
    .prepare(`SELECT full_name, preferred_currency FROM profiles WHERE id = ?`)
    .get(user.id);

  return {
    access_token: rawToken,
    refresh_token: rawToken,
    token_type: 'bearer',
    expires_at: Math.floor(new Date(expiresAt).getTime() / 1000),
    user: {
      id: user.id,
      email: user.email,
      created_at: user.created_at,
      user_metadata: {
        full_name: profile?.full_name ?? '',
        preferred_currency: profile?.preferred_currency ?? 'GHS',
      },
    },
  };
}

function issueSession(db, userId) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = sessionExpiryIso();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, userId, expiresAt, nowIso());
  return { rawToken, expiresAt };
}

export function createMoneyTrackServer(db, options = {}) {
  const silentLogs = Boolean(options.silentLogs);

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, engine: 'node:sqlite', status: 'healthy' });
        return;
      }

      // ---------------------------------------------------------------------
      // Auth Endpoints
      // ---------------------------------------------------------------------
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const fullName = String(body.fullName || '').trim();
        const preferredCurrency = String(body.preferredCurrency || 'GHS')
          .trim()
          .toUpperCase();

        if (!email || !email.includes('@')) {
          throw new HttpError(400, 'Please enter a valid email address.');
        }
        if (!isValidPasswordStrength(password)) {
          throw new HttpError(
            400,
            'Password must be at least 8 characters and include a letter and a number.',
          );
        }

        const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
        if (existing) {
          throw new HttpError(409, 'User already registered');
        }

        const userId = newUuid();
        const ts = nowIso();
        const passwordHash = hashPassword(password);

        const session = withTransaction(db, () => {
          db.prepare(
            `INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
          ).run(userId, email, passwordHash, ts, ts);

          db.prepare(
            `INSERT INTO profiles (id, email, full_name, preferred_currency, theme_preference, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'system', ?, ?)`,
          ).run(userId, email, fullName, preferredCurrency || 'GHS', ts, ts);

          seedDefaultCategoriesForUser(db, userId);
          return issueSession(db, userId);
        });

        const user = { id: userId, email, created_at: ts };
        sendJson(res, 201, {
          user: buildSessionPayload(db, user, session.rawToken, session.expiresAt).user,
          session: buildSessionPayload(db, user, session.rawToken, session.expiresAt),
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        const row = db
          .prepare(`SELECT id, email, password_hash, created_at FROM users WHERE email = ?`)
          .get(email);

        if (!row || !verifyPassword(password, row.password_hash)) {
          throw new HttpError(401, 'Invalid login credentials');
        }

        const session = issueSession(db, row.id);
        const payload = buildSessionPayload(db, row, session.rawToken, session.expiresAt);
        sendJson(res, 200, { user: payload.user, session: payload });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/session') {
        const auth = authenticateRequest(db, req);
        if (!auth) {
          sendJson(res, 200, { session: null });
          return;
        }
        const row = db
          .prepare(`SELECT expires_at FROM sessions WHERE token_hash = ?`)
          .get(auth.tokenHash);
        const payload = buildSessionPayload(
          db,
          auth.user,
          auth.rawToken,
          row?.expires_at || sessionExpiryIso(),
        );
        sendJson(res, 200, { session: payload });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        const auth = authenticateRequest(db, req);
        if (auth) {
          db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(auth.tokenHash);
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/forgot-password') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) {
          throw new HttpError(400, 'Please enter a valid email address.');
        }

        const userRow = db.prepare(`SELECT id, email FROM users WHERE email = ?`).get(email);
        if (userRow) {
          const rawCode = generateOpaqueToken(16);
          const tokenHash = hashToken(rawCode);
          db.prepare(
            `INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
          ).run(tokenHash, userRow.id, resetExpiryIso(), nowIso());
          if (!silentLogs) {
            console.info(
              `[MoneyTrack Local Auth] Password reset for ${userRow.email}:\n` +
                `  Web:    http://localhost:8081/reset-password?code=${rawCode}&type=recovery\n` +
                `  Mobile: moneytrack://reset-password?code=${rawCode}&type=recovery`,
            );
          }
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/exchange-code') {
        const body = await readJsonBody(req);
        const code = String(body.code || '').trim();
        if (!code) throw new HttpError(400, 'Recovery code is required.');

        const tokenHash = hashToken(code);
        const resetRow = db
          .prepare(
            `SELECT pr.token_hash, pr.user_id, pr.expires_at, pr.used_at, u.email, u.created_at
             FROM password_resets pr
             JOIN users u ON u.id = pr.user_id
             WHERE pr.token_hash = ?`,
          )
          .get(tokenHash);

        if (!resetRow || resetRow.used_at || resetRow.expires_at <= nowIso()) {
          throw new HttpError(400, 'Recovery link is invalid or has expired.');
        }

        db.prepare(`UPDATE password_resets SET used_at = ? WHERE token_hash = ?`).run(
          nowIso(),
          tokenHash,
        );
        const session = issueSession(db, resetRow.user_id);
        const payload = buildSessionPayload(
          db,
          { id: resetRow.user_id, email: resetRow.email, created_at: resetRow.created_at },
          session.rawToken,
          session.expiresAt,
        );
        sendJson(res, 200, { user: payload.user, session: payload });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/update-password') {
        const auth = authenticateRequest(db, req);
        if (!auth) throw new HttpError(401, 'Authentication required.');

        const body = await readJsonBody(req);
        const newPassword = String(body.password || '');
        if (!isValidPasswordStrength(newPassword)) {
          throw new HttpError(
            400,
            'Password must be at least 8 characters and include a letter and a number.',
          );
        }

        const currentRow = db
          .prepare(`SELECT password_hash FROM users WHERE id = ?`)
          .get(auth.user.id);
        if (currentRow && verifyPassword(newPassword, currentRow.password_hash)) {
          throw new HttpError(400, 'New password should be different from the old password (same password).');
        }

        db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
          hashPassword(newPassword),
          nowIso(),
          auth.user.id,
        );
        sendJson(res, 200, { user: { id: auth.user.id, email: auth.user.email } });
        return;
      }

      // ---------------------------------------------------------------------
      // Authenticated SQL Query & RPC Endpoints
      // ---------------------------------------------------------------------
      const auth = authenticateRequest(db, req);
      if (!auth) {
        throw new HttpError(401, 'Authentication required.');
      }

      if (req.method === 'POST' && pathname === '/api/query') {
        const body = await readJsonBody(req);
        const { table, action } = body;

        if (action === 'select') {
          const result = handleSelectQuery(db, auth.user, table, body);
          sendJson(res, 200, result);
          return;
        }

        if (action === 'insert' || action === 'upsert') {
          const result = withTransaction(db, () =>
            handleInsertOrUpsert(db, auth.user, table, body.payload, {
              upsert: action === 'upsert',
              onConflict: body.onConflict,
              ignoreDuplicates: Boolean(body.ignoreDuplicates),
              returning: Boolean(body.returning),
              single: Boolean(body.single),
            }),
          );
          sendJson(res, 200, result);
          return;
        }

        if (action === 'update') {
          const result = withTransaction(db, () =>
            handleUpdateQuery(db, auth.user, table, body.payload, body),
          );
          sendJson(res, 200, result);
          return;
        }

        if (action === 'delete') {
          const result = withTransaction(db, () => handleDeleteQuery(db, auth.user, table, body));
          sendJson(res, 200, result);
          return;
        }

        throw new HttpError(400, `Unsupported query action: ${action}`);
      }

      const rpcMatch = pathname.match(/^\/api\/rpc\/([a-z0-9_]+)$/);
      if (req.method === 'POST' && rpcMatch) {
        const fnName = rpcMatch[1];
        const body = await readJsonBody(req);
        const result = handleRpcCall(db, auth.user, fnName, body);
        sendJson(res, 200, result);
        return;
      }

      throw new HttpError(404, `Route not found: ${req.method} ${pathname}`);
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: { message: err.message } });
        return;
      }
      const message = err instanceof Error ? err.message : 'Internal SQL server error.';
      if (!silentLogs) {
        console.error('[MoneyTrack SQL Server Error]', err);
      }
      sendJson(res, 500, { error: { message } });
    }
  });
}
