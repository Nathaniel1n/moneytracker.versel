import { HttpError, hasGroupRole, isGroupMember } from './dataHandlers.mjs';
import { withTransaction } from './db.mjs';
import { generateOpaqueToken, hashToken, newUuid, nowIso } from './security.mjs';

export function handleRpcCall(db, user, fnName, args = {}) {
  switch (fnName) {
    case 'reassign_and_delete_category': {
      const { target_category_id, replacement_category_id } = args;
      if (!target_category_id || !replacement_category_id || target_category_id === replacement_category_id) {
        throw new HttpError(400, 'Target and different replacement category IDs are required.');
      }
      const target = db
        .prepare(`SELECT id, user_id, category_type FROM categories WHERE id = ?`)
        .get(target_category_id);
      const replacement = db
        .prepare(`SELECT id, user_id, category_type FROM categories WHERE id = ?`)
        .get(replacement_category_id);
      if (!target || target.user_id !== user.id) {
        throw new HttpError(404, 'Target category not found.');
      }
      if (!replacement || replacement.user_id !== user.id) {
        throw new HttpError(404, 'Replacement category not found.');
      }
      if (target.category_type !== replacement.category_type) {
        throw new HttpError(400, 'Replacement category must have the same type.');
      }
      withTransaction(db, () => {
        const ts = nowIso();
        db.prepare(`UPDATE transactions SET category_id = ?, updated_at = ? WHERE user_id = ? AND category_id = ?`)
          .run(replacement_category_id, ts, user.id, target_category_id);
        db.prepare(`UPDATE recurring_transactions SET category_id = ?, updated_at = ? WHERE user_id = ? AND category_id = ?`)
          .run(replacement_category_id, ts, user.id, target_category_id);
        db.prepare(`DELETE FROM budgets WHERE user_id = ? AND category_id = ?`)
          .run(user.id, target_category_id);
        db.prepare(`DELETE FROM categories WHERE user_id = ? AND id = ?`)
          .run(user.id, target_category_id);
      });
      return { data: null };
    }

    case 'list_group_member_profiles': {
      const { target_group_id } = args;
      if (!target_group_id || !isGroupMember(db, target_group_id, user.id)) {
        throw new HttpError(403, 'Not authorized to view members of this group.');
      }
      const rows = db
        .prepare(
          `SELECT gm.id AS member_id,
                  gm.group_id,
                  gm.user_id,
                  gm.role,
                  COALESCE(NULLIF(trim(p.full_name), ''), p.email, 'Member') AS full_name,
                  p.avatar_url,
                  gm.created_at AS joined_at
           FROM group_members gm
           LEFT JOIN profiles p ON p.id = gm.user_id
           WHERE gm.group_id = ?
           ORDER BY CASE gm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, gm.created_at ASC`,
        )
        .all(target_group_id);
      return { data: rows };
    }

    case 'list_group_transactions': {
      const { target_group_id } = args;
      if (!target_group_id || !isGroupMember(db, target_group_id, user.id)) {
        throw new HttpError(403, 'Not authorized to view transactions of this group.');
      }
      const rows = db
        .prepare(
          `SELECT t.id,
                  t.user_id,
                  COALESCE(NULLIF(trim(p.full_name), ''), p.email, 'Member') AS creator_name,
                  t.group_id,
                  t.account_id,
                  t.transfer_account_id,
                  t.category_id,
                  COALESCE(c.name, 'Uncategorized') AS category_name,
                  t.title,
                  t.notes,
                  t.transaction_type,
                  t.classification,
                  t.amount_minor,
                  t.currency,
                  t.reporting_currency,
                  t.exchange_rate,
                  t.converted_amount_minor,
                  t.exchange_rate_at,
                  t.occurred_at,
                  t.version,
                  t.created_at,
                  t.updated_at
           FROM transactions t
           LEFT JOIN profiles p ON p.id = t.user_id
           LEFT JOIN categories c ON c.id = t.category_id
           WHERE t.group_id = ? AND t.deleted_at IS NULL
           ORDER BY t.occurred_at DESC`,
        )
        .all(target_group_id);
      return { data: rows };
    }

    case 'create_group_invitation': {
      const {
        target_group_id,
        p_invitee_email,
        p_role = 'member',
        p_expires_in_hours = 72,
      } = args;
      const cleanEmail = String(p_invitee_email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new HttpError(400, 'Valid invitee email is required.');
      }
      if (p_role !== 'admin' && p_role !== 'member') {
        throw new HttpError(400, 'Invalid role. Allowed roles: admin, member.');
      }
      if (!hasGroupRole(db, target_group_id, user.id, ['owner', 'admin'])) {
        throw new HttpError(403, 'Only group owners or admins can send invitations.');
      }
      if (p_role === 'admin' && !hasGroupRole(db, target_group_id, user.id, ['owner'])) {
        throw new HttpError(403, 'Only the group owner can invite an admin.');
      }

      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      const hours = Math.min(720, Math.max(1, Number(p_expires_in_hours) || 72));
      const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
      const invId = newUuid();
      const ts = nowIso();

      db.prepare(
        `INSERT INTO invitations (id, group_id, invited_by, invitee_email, role, token_hash, status, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      ).run(invId, target_group_id, user.id, cleanEmail, p_role, tokenHash, expiresAt, ts, ts);

      return {
        data: [
          {
            invitation_id: invId,
            raw_token: rawToken,
            expires_at: expiresAt,
          },
        ],
      };
    }

    case 'accept_group_invitation': {
      const rawToken = String(args.p_raw_token || '').trim();
      if (!rawToken) throw new HttpError(400, 'Invitation token is required.');

      const tokenHash = hashToken(rawToken);
      const inv = db
        .prepare(`SELECT * FROM invitations WHERE token_hash = ?`)
        .get(tokenHash);
      if (!inv) {
        throw new HttpError(404, 'Invitation token is invalid.');
      }
      if (inv.status !== 'pending') {
        throw new HttpError(400, `Invitation is no longer active (status: ${inv.status}).`);
      }
      if (inv.expires_at <= nowIso()) {
        db.prepare(`UPDATE invitations SET status = 'expired', updated_at = ? WHERE id = ?`).run(
          nowIso(),
          inv.id,
        );
        throw new HttpError(400, 'Invitation has expired.');
      }
      if (String(inv.invitee_email).toLowerCase() !== String(user.email).toLowerCase()) {
        throw new HttpError(403, 'This invitation was issued for a different email address.');
      }

      withTransaction(db, () => {
        const ts = nowIso();
        db.prepare(
          `INSERT OR IGNORE INTO group_members (id, group_id, user_id, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(newUuid(), inv.group_id, user.id, inv.role, ts, ts);
        db.prepare(`UPDATE invitations SET status = 'accepted', updated_at = ? WHERE id = ?`).run(
          ts,
          inv.id,
        );
      });

      return { data: inv.group_id };
    }

    case 'delete_my_account': {
      withTransaction(db, () => {
        db.prepare(`DELETE FROM savings_contributions WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM savings_goals WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM budgets WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM transactions WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM recurring_transactions WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM categories WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM accounts WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM invitations WHERE invited_by = ?`).run(user.id);
        db.prepare(`DELETE FROM group_members WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM groups WHERE owner_id = ?`).run(user.id);
        db.prepare(`DELETE FROM password_resets WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(user.id);
        db.prepare(`DELETE FROM profiles WHERE id = ?`).run(user.id);
        db.prepare(`DELETE FROM users WHERE id = ?`).run(user.id);
      });
      return { data: null };
    }

    default:
      throw new HttpError(404, `Unknown RPC function: ${fnName}`);
  }
}
