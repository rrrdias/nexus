import { sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

const DEFAULT_REVOCATION_TTL_MS = 24 * 60 * 60 * 1000;

// Caches em memória para validação instantânea sem ir ao banco em toda requisição
const revokedSids = new Map<string, number>(); // sid -> expiresAtMs
const revokedUsersBefore = new Map<string, number>(); // userId -> revokedAtMs

let ensuredTable = false;

export async function ensureSsoRevokedTable(
  db: PostgresJsDatabase<any>,
): Promise<void> {
  if (ensuredTable) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "sso_revoked_sessions" (
        "sid" text PRIMARY KEY,
        "user_id" text,
        "revoked_at" timestamp with time zone NOT NULL DEFAULT now(),
        "expires_at" timestamp with time zone NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS "idx_sso_revoked_user" ON "sso_revoked_sessions" ("user_id")
    `);
    ensuredTable = true;
  } catch (err: any) {
    console.warn(
      '[SsoRevocation] Erro ao garantir tabela sso_revoked_sessions:',
      err?.message,
    );
  }
}

function pruneMaps(now: number) {
  if (revokedSids.size > 5000) {
    for (const [k, exp] of revokedSids.entries()) {
      if (exp <= now) revokedSids.delete(k);
    }
  }
  if (revokedUsersBefore.size > 2000) {
    for (const [k, ts] of revokedUsersBefore.entries()) {
      if (now - ts > DEFAULT_REVOCATION_TTL_MS) revokedUsersBefore.delete(k);
    }
  }
}

export async function markSsoSessionRevoked(
  db: PostgresJsDatabase<any>,
  opts: {
    sid?: string;
    userId?: string;
    ttlMs?: number;
  },
): Promise<void> {
  const now = Date.now();
  const ttl = opts.ttlMs ?? DEFAULT_REVOCATION_TTL_MS;
  const expiresAt = new Date(now + ttl);

  pruneMaps(now);

  const cleanSid = (opts.sid || '').trim();
  const cleanUserId = (opts.userId || '').trim();

  if (cleanSid) {
    revokedSids.set(cleanSid, now + ttl);
  } else if (cleanUserId) {
    revokedUsersBefore.set(cleanUserId, now);
  }

  await ensureSsoRevokedTable(db);
  const recordKey = cleanSid || `user:${cleanUserId}:${now}`;

  try {
    await db.execute(sql`
      INSERT INTO "sso_revoked_sessions" ("sid", "user_id", "revoked_at", "expires_at")
      VALUES (${recordKey}, ${cleanUserId || null}, ${new Date(now).toISOString()}::timestamptz, ${expiresAt.toISOString()}::timestamptz)
      ON CONFLICT ("sid") DO UPDATE SET
        "revoked_at" = EXCLUDED."revoked_at",
        "expires_at" = EXCLUDED."expires_at"
    `);
  } catch (err: any) {
    console.warn(
      '[SsoRevocation] Erro ao persistir sessão SSO revogada:',
      err?.message,
    );
  }
}

export async function isSsoSessionRevoked(
  db: PostgresJsDatabase<any>,
  sid?: string,
  userId?: string,
  tokenIatSec?: number,
): Promise<boolean> {
  const cleanSid = (sid || '').trim();
  const cleanUserId = (userId || '').trim();
  const now = Date.now();

  if (cleanSid) {
    const exp = revokedSids.get(cleanSid);
    if (exp && exp > now) {
      return true;
    }
  }

  if (cleanUserId && typeof tokenIatSec === 'number') {
    const revokedAtMs = revokedUsersBefore.get(cleanUserId);
    if (revokedAtMs && tokenIatSec * 1000 <= revokedAtMs) {
      return true;
    }
  }

  if (!cleanSid) {
    return false;
  }

  try {
    await ensureSsoRevokedTable(db);
    const result = await db.execute(sql`
      SELECT "sid", "expires_at"
      FROM "sso_revoked_sessions"
      WHERE "sid" = ${cleanSid} AND "expires_at" > now()
      LIMIT 1
    `);
    const rows = Array.isArray(result) ? result : (result as any)?.rows ?? [];
    if (rows.length > 0) {
      revokedSids.set(cleanSid, now + DEFAULT_REVOCATION_TTL_MS);
      return true;
    }
  } catch {
    // Em falha pontual de consulta, confia no cache em memória
  }

  return false;
}
