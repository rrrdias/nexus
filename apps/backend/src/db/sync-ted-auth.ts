import * as dotenv from 'dotenv';
import * as path from 'path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as schema from './schema';

dotenv.config();
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

interface CliFlags {
  dryRun: boolean;
  overwritePasswords: boolean;
  overwriteRoles: boolean;
  urlOverride?: string;
}

function parseArgs(argv: string[]): CliFlags {
  const flags: CliFlags = {
    dryRun: argv.includes('--dry-run'),
    overwritePasswords: argv.includes('--overwrite-passwords'),
    overwriteRoles: argv.includes('--overwrite-roles'),
  };

  const urlIdx = argv.indexOf('--url');
  if (urlIdx >= 0 && argv[urlIdx + 1]) {
    flags.urlOverride = argv[urlIdx + 1].trim();
  }

  return flags;
}

function encodeBasic(clientId: string, clientSecret: string): string {
  const u = encodeURIComponent(clientId).replace(/%20/g, '+');
  const p = encodeURIComponent(clientSecret).replace(/%20/g, '+');
  return `Basic ${Buffer.from(`${u}:${p}`, 'utf8').toString('base64')}`;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL não definida.');
  }

  const baseUrl = (
    flags.urlOverride ||
    process.env.TED_AUTH_URL ||
    process.env.AUTH_AUTHENTIK_INTERNAL_URL ||
    process.env.AUTH_AUTHENTIK_ISSUER ||
    'http://localhost:9000'
  )
    .trim()
    .replace(/\/+$/, '');

  const clientId = (
    process.env.TED_AUTH_CLIENT_ID ||
    process.env.AUTH_AUTHENTIK_ID ||
    'nexushub-client'
  ).trim();

  const clientSecret = (
    process.env.TED_AUTH_CLIENT_SECRET ||
    process.env.AUTH_AUTHENTIK_SECRET ||
    'nexushub-dev-secret-change-me'
  ).trim();

  const sqlClient = postgres(databaseUrl, { max: 4 });
  const db = drizzle(sqlClient, { schema });

  try {
    const allUsers = await db.select().from(schema.users);
    const groupLinks = await db
      .select({
        userId: schema.userGroups.userId,
        groupName: schema.groups.name,
      })
      .from(schema.userGroups)
      .innerJoin(schema.groups, eq(schema.userGroups.groupId, schema.groups.id));

    const rolesByUserId = new Map<string, string[]>();
    for (const link of groupLinks) {
      const list = rolesByUserId.get(link.userId) ?? [];
      if (link.groupName && !list.includes(link.groupName)) {
        list.push(link.groupName);
      }
      rolesByUserId.set(link.userId, list);
    }

    const payloadUsers = allUsers
      .filter((u) => Boolean(u.email && u.email.includes('@')))
      .map((u) => {
        const email = u.email.trim().toLowerCase();
        const username = (u.userid || '').trim() || email.split('@')[0];
        const roles = rolesByUserId.get(u.id) ?? [];
        const globalGroups = roles.includes('Super Admin') ? ['Super Admin'] : [];

        return {
          email,
          username,
          name: (u.name || '').trim() || username,
          ...(u.password ? { passwordHash: u.password } : {}),
          isActive: u.isActive ?? true,
          roles,
          globalGroups,
        };
      });

    console.log(
      `[sync-ted-auth] Enviando ${payloadUsers.length} usuário(s) do NexusHub para ${baseUrl}/api/sync/users (dryRun=${flags.dryRun})...`,
    );

    const res = await fetch(`${baseUrl}/api/sync/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: encodeBasic(clientId, clientSecret),
      },
      body: JSON.stringify({
        users: payloadUsers,
        dryRun: flags.dryRun,
        overwritePasswordHash: flags.overwritePasswords,
        overwriteRoles: flags.overwriteRoles,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}: ${data?.message || JSON.stringify(data)}`,
      );
    }

    console.log('[sync-ted-auth] Resultado:', JSON.stringify(data.summary, null, 2));
    const errors = (data.items || []).filter((i: any) => i.action === 'error');
    if (errors.length > 0) {
      console.warn('[sync-ted-auth] Itens com erro:', errors);
    }
  } finally {
    await sqlClient.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('[sync-ted-auth] Falha na sincronização:', err?.message || err);
  process.exit(1);
});
