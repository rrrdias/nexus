import {
  Injectable,
  Inject,
  Optional,
  UnauthorizedException,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { DB_CONNECTION } from '../db/db.provider';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { users, userGroups, groups, passwordResetTokens } from '../db/schema';
import { eq, or, and, gt, isNull, ilike, sql } from 'drizzle-orm';
import { verifyPassword, hashPassword } from '../users/password.util';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import {
  fetchOidcUserInfo,
  verifyOidcIdToken,
  verifyOidcLogoutToken,
} from './oidc-jwks.util';
import {
  ensureSsoRevokedTable,
  isSsoSessionRevoked,
  markSsoSessionRevoked,
} from './sso-revocation.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RbacGuard } from './rbac.guard';

@Injectable()
export class AuthService implements OnModuleInit {
  private hasEnsuredPasswordResetTable = false;
  private hasEnsuredSsoColumns = false;

  constructor(
    @Inject(DB_CONNECTION) private readonly db: PostgresJsDatabase<any>,
    private jwtService: JwtService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async onModuleInit() {
    await Promise.all([
      this.ensurePasswordResetTable(),
      this.ensureSsoUserColumns(),
      ensureSsoRevokedTable(this.db),
    ]);
  }

  async ensureSsoUserColumns() {
    if (this.hasEnsuredSsoColumns) return;
    try {
      await this.db.execute(sql`
        ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "external_id" text;
        ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "auth_provider" text DEFAULT 'local';
        CREATE UNIQUE INDEX IF NOT EXISTS "idx_user_external_id" ON "user" ("external_id") WHERE "external_id" IS NOT NULL;
      `);
      this.hasEnsuredSsoColumns = true;
    } catch (err: any) {
      console.warn(
        '[AuthService] Erro ao garantir colunas SSO na tabela user:',
        err?.message,
      );
    }
  }

  async ensurePasswordResetTable() {
    if (this.hasEnsuredPasswordResetTable) return;
    try {
      await this.db.execute(sql`
        CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
          "id" text PRIMARY KEY,
          "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
          "email" text NOT NULL,
          "token" text NOT NULL UNIQUE,
          "expires_at" timestamp with time zone NOT NULL,
          "used_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "idx_pwd_reset_token" ON "password_reset_tokens" ("token");
        CREATE INDEX IF NOT EXISTS "idx_pwd_reset_user" ON "password_reset_tokens" ("user_id");
        CREATE INDEX IF NOT EXISTS "idx_pwd_reset_email" ON "password_reset_tokens" ("email");
      `);
      this.hasEnsuredPasswordResetTable = true;
    } catch (err: any) {
      console.warn(
        '[AuthService] Erro ao garantir schema de password_reset_tokens:',
        err?.message,
      );
    }
  }

  async login(
    login: string,
    pass: string,
    context?: { ipAddress?: string; userAgent?: string },
  ) {
    const ipAddress = context?.ipAddress;
    const userAgent = context?.userAgent;

    const userResult = await this.db
      .select()
      .from(users)
      .where(or(eq(users.email, login), eq(users.userid, login)))
      .limit(1);

    if (userResult.length === 0) {
      await this.auditService?.record({
        userEmail: login,
        action: 'LOGIN_FAILED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: 'Usuário não encontrado',
      });
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const user = userResult[0];
    if (!user.password) {
      await this.auditService?.record({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        action: 'LOGIN_FAILED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: 'Tentativa de login local em conta exclusiva SSO',
      });
      throw new UnauthorizedException(
        'Esta conta utiliza acesso exclusivo via Portal Único (SSO).',
      );
    }

    const isMatch = await verifyPassword(pass, user.password);
    if (!isMatch) {
      await this.auditService?.record({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        action: 'LOGIN_FAILED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: 'Senha incorreta',
      });
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (!user.isActive) {
      await this.auditService?.record({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        action: 'LOGIN_BLOCKED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: 'Tentativa de login com conta desativada',
      });
      throw new UnauthorizedException('Usuário inativo');
    }

    const adminGroups = await this.db
      .select()
      .from(userGroups)
      .innerJoin(groups, eq(userGroups.groupId, groups.id))
      .where(eq(userGroups.userId, user.id));

    const isSuperAdmin = adminGroups.some(
      (g) => g.group.name === 'Super Admin',
    );

    const groupNames = adminGroups.map((g) => g.group.name);

    await this.auditService?.record({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      action: 'LOGIN',
      category: 'AUTH',
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        isSuperAdmin,
        groups: groupNames,
      },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      isSuperAdmin,
      isDisabled: !user.isActive,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin,
        groups: groupNames,
        authProvider: 'local' as const,
      },
    };
  }

  async refreshToken(
    userId: string,
    context?: { sid?: string; authProvider?: string },
  ) {
    if (!userId) {
      throw new UnauthorizedException('Usuário não identificado');
    }

    if (context?.sid && (await isSsoSessionRevoked(this.db, context.sid, userId))) {
      throw new UnauthorizedException('Sessão SSO encerrada no provedor.');
    }

    const userResult = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (userResult.length === 0 || !userResult[0].isActive) {
      throw new UnauthorizedException('Usuário inativo ou não encontrado');
    }

    const user = userResult[0];

    const adminGroups = await this.db
      .select()
      .from(userGroups)
      .innerJoin(groups, eq(userGroups.groupId, groups.id))
      .where(eq(userGroups.userId, user.id));

    const isSuperAdmin = adminGroups.some(
      (g) => g.group.name === 'Super Admin',
    );
    const groupNames = adminGroups.map((g) => g.group.name);

    const effectiveProvider =
      context?.authProvider ||
      ((user.authProvider as 'local' | 'authentik') || 'local');

    const payload = {
      sub: user.id,
      email: user.email,
      isSuperAdmin,
      isDisabled: !user.isActive,
      authProvider: effectiveProvider,
      ...(context?.sid ? { sid: context.sid } : {}),
    };

    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin,
        groups: groupNames,
        authProvider: effectiveProvider as 'local' | 'authentik',
        ...(context?.sid ? { ssoSessionId: context.sid } : {}),
      },
    };
  }

  /**
   * Valida id_token OIDC do Authentik via JWKS, realiza provisionamento JIT opcional
   * e emite o JWT interno do Nexus Core preservando RBAC e trilha de auditoria.
   */
  async loginWithAuthentik(
    idToken: string,
    oidcAccessToken?: string,
    context?: { ipAddress?: string; userAgent?: string },
  ) {
    const ipAddress = context?.ipAddress;
    const userAgent = context?.userAgent;
    const issuer = (process.env.AUTH_AUTHENTIK_ISSUER || '').trim();
    const clientId = (process.env.AUTH_AUTHENTIK_ID || '').trim();
    const internalUrl =
      (process.env.AUTH_AUTHENTIK_INTERNAL_URL || '').trim() || undefined;

    if (!issuer || !clientId) {
      throw new UnauthorizedException(
        'Autenticação via Portal Único (Authentik) não configurada neste servidor.',
      );
    }

    let claims;
    try {
      claims = await verifyOidcIdToken(idToken, {
        issuer,
        clientId,
        internalUrl,
      });
    } catch (err: any) {
      await this.auditService?.record({
        action: 'SSO_LOGIN_FAILED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: `Falha na validação OIDC (Authentik): ${err?.message || 'token inválido'}`,
      });
      throw new UnauthorizedException(
        'Token de autenticação do Portal Único inválido ou expirado.',
      );
    }

    let enrichedClaims: Record<string, unknown> = { ...claims };
    if ((!enrichedClaims.email || !enrichedClaims.name) && oidcAccessToken) {
      try {
        const userInfo = await fetchOidcUserInfo(
          issuer,
          oidcAccessToken,
          internalUrl,
        );
        enrichedClaims = { ...userInfo, ...enrichedClaims };
        if (!enrichedClaims.email && userInfo.email) {
          enrichedClaims.email = userInfo.email;
        }
        if (!enrichedClaims.name && userInfo.name) {
          enrichedClaims.name = userInfo.name;
        }
        if (!enrichedClaims.groups && userInfo.groups) {
          enrichedClaims.groups = userInfo.groups;
        }
      } catch (err: any) {
        console.warn(
          '[AuthService] Falha opcional ao consultar UserInfo do Authentik:',
          err?.message,
        );
      }
    }

    const sub = String(enrichedClaims.sub || '').trim();
    const email = String(enrichedClaims.email || '')
      .trim()
      .toLowerCase();
    const preferredUsername =
      typeof enrichedClaims.preferred_username === 'string'
        ? enrichedClaims.preferred_username.trim()
        : '';
    const displayName =
      (typeof enrichedClaims.name === 'string' && enrichedClaims.name.trim()) ||
      email.split('@')[0] ||
      'Usuário SSO';
    const picture =
      typeof enrichedClaims.picture === 'string' &&
      enrichedClaims.picture.trim()
        ? enrichedClaims.picture.trim()
        : null;

    if (!sub || !email) {
      throw new UnauthorizedException(
        'O Portal Único não retornou identificador ou e-mail válido para acesso ao Nexus.',
      );
    }

    const matchConditions = [
      eq(users.externalId, sub),
      ilike(users.email, email),
    ];
    if (preferredUsername) {
      matchConditions.push(eq(users.userid, preferredUsername));
    }

    const candidates = await this.db
      .select()
      .from(users)
      .where(or(...matchConditions))
      .limit(5);

    let user =
      candidates.find((c) => c.externalId === sub) ||
      candidates.find((c) => (c.email || '').toLowerCase() === email) ||
      candidates[0];

    if (user) {
      if (!user.isActive) {
        await this.auditService?.record({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          action: 'SSO_LOGIN_BLOCKED',
          category: 'AUTH',
          status: 'FAILURE',
          ipAddress,
          userAgent,
          details: 'Tentativa de login SSO em conta desativada no Nexus',
        });
        throw new UnauthorizedException('Usuário inativo');
      }

      const now = new Date();
      const nextAuthProvider = user.password
        ? user.authProvider || 'local'
        : 'authentik';

      await this.db
        .update(users)
        .set({
          externalId: user.externalId || sub,
          name: user.name || displayName,
          image: user.image || picture,
          authProvider: nextAuthProvider,
          lastLoginAt: now,
        })
        .where(eq(users.id, user.id));

      user = {
        ...user,
        externalId: user.externalId || sub,
        name: user.name || displayName,
        image: user.image || picture,
        authProvider: nextAuthProvider,
        lastLoginAt: now,
      };
    } else {
      let safeUserid: string | null = preferredUsername || null;
      if (safeUserid) {
        const existingUserid = await this.db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.userid, safeUserid))
          .limit(1);
        if (existingUserid.length > 0) {
          safeUserid = null;
        }
      }

      const newUserId = crypto.randomUUID();
      const now = new Date();
      await this.db.insert(users).values({
        id: newUserId,
        name: displayName,
        email,
        image: picture,
        password: null,
        externalId: sub,
        authProvider: 'authentik',
        isActive: true,
        userid: safeUserid,
        emailVerified: now,
        lastLoginAt: now,
      });

      user = {
        id: newUserId,
        name: displayName,
        email,
        emailVerified: now,
        image: picture,
        password: null,
        externalId: sub,
        authProvider: 'authentik',
        isActive: true,
        userid: safeUserid,
        lastLoginAt: now,
      };
    }

    // Sincronização aditiva opcional de grupos enviados pelo Authentik
    const oidcGroups = Array.isArray(enrichedClaims.groups)
      ? enrichedClaims.groups
          .filter(
            (g): g is string => typeof g === 'string' && Boolean(g.trim()),
          )
          .map((g) => g.trim())
      : [];

    if (oidcGroups.length > 0) {
      const candidateGroupNames = new Set<string>();
      for (const rawGroup of oidcGroups) {
        candidateGroupNames.add(rawGroup.toLowerCase());
        const stripped = rawGroup.replace(/^nexus\s*[-–:]\s*/i, '').trim();
        if (stripped) {
          candidateGroupNames.add(stripped.toLowerCase());
        }
      }

      const allNexusGroups = await this.db.select().from(groups);
      const matchedGroupIds = allNexusGroups
        .filter((g) => candidateGroupNames.has((g.name || '').toLowerCase()))
        .map((g) => g.id);

      if (matchedGroupIds.length > 0) {
        await this.db
          .insert(userGroups)
          .values(
            matchedGroupIds.map((groupId) => ({
              userId: user.id,
              groupId,
            })),
          )
          .onConflictDoNothing();
      }
    }

    const adminGroups = await this.db
      .select()
      .from(userGroups)
      .innerJoin(groups, eq(userGroups.groupId, groups.id))
      .where(eq(userGroups.userId, user.id));

    const isSuperAdmin = adminGroups.some(
      (g) => g.group.name === 'Super Admin',
    );
    const groupNames = adminGroups.map((g) => g.group.name);

    JwtAuthGuard.clearCache(user.id);
    RbacGuard.clearCache(user.id);

    await this.auditService?.record({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      action: 'SSO_LOGIN',
      category: 'AUTH',
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        provider: 'authentik',
        isSuperAdmin,
        groups: groupNames,
      },
    });

    const ssoSessionId =
      typeof claims.sid === 'string' && claims.sid.trim()
        ? claims.sid.trim()
        : undefined;

    const payload = {
      sub: user.id,
      email: user.email,
      isSuperAdmin,
      isDisabled: !user.isActive,
      authProvider: 'authentik' as const,
      ...(ssoSessionId ? { sid: ssoSessionId } : {}),
    };

    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin,
        groups: groupNames,
        authProvider: 'authentik' as const,
        ...(ssoSessionId ? { ssoSessionId } : {}),
      },
    };
  }

  /**
   * Processa notificação OIDC Back-Channel Logout enviada pelo Sistemas TED Auth,
   * revogando imediatamente a sessão SSO (sid) no Nexus Core.
   */
  async handleBackchannelLogout(
    logoutToken: string,
    context?: { ipAddress?: string; userAgent?: string },
  ) {
    const issuer = (process.env.AUTH_AUTHENTIK_ISSUER || '').trim();
    const clientId = (process.env.AUTH_AUTHENTIK_ID || '').trim();
    const internalUrl =
      (process.env.AUTH_AUTHENTIK_INTERNAL_URL || '').trim() || undefined;

    if (!issuer || !clientId) {
      throw new UnauthorizedException(
        'Autenticação via Portal Único não configurada neste servidor.',
      );
    }

    let claims;
    try {
      claims = await verifyOidcLogoutToken(logoutToken, {
        issuer,
        clientId,
        internalUrl,
      });
    } catch (err: any) {
      await this.auditService?.record({
        action: 'SSO_BACKCHANNEL_LOGOUT_FAILED',
        category: 'AUTH',
        status: 'FAILURE',
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: err?.message || 'logout_token inválido',
      });
      throw new UnauthorizedException('logout_token OIDC inválido.');
    }

    let localUser: { id: string; email: string; name: string | null } | undefined;
    if (claims.sub) {
      const found = await this.db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.externalId, claims.sub))
        .limit(1);
      localUser = found[0];
    }

    await markSsoSessionRevoked(this.db, {
      sid: claims.sid,
      userId: localUser?.id,
    });

    if (localUser?.id) {
      JwtAuthGuard.clearCache(localUser.id);
      RbacGuard.clearCache(localUser.id);
    } else {
      JwtAuthGuard.clearCache();
      RbacGuard.clearCache();
    }

    await this.auditService?.record({
      userId: localUser?.id,
      userEmail: localUser?.email,
      userName: localUser?.name ?? undefined,
      action: 'SSO_BACKCHANNEL_LOGOUT',
      category: 'AUTH',
      status: 'SUCCESS',
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        sid: claims.sid || null,
        externalSub: claims.sub || null,
      },
    });

    return { ok: true };
  }

  /**
   * Solicita redefinição de senha com envio de e-mail e token temporário seguro
   */
  async forgotPassword(
    identifier: string,
    context?: { ipAddress?: string; userAgent?: string; originUrl?: string },
  ) {
    await this.ensurePasswordResetTable();

    const cleanId = identifier?.trim();
    if (!cleanId) {
      throw new BadRequestException('Informe o usuário ou e-mail cadastrado.');
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(or(eq(users.email, cleanId), eq(users.userid, cleanId)))
      .limit(1);

    // Se o usuário existir e estiver ativo, geramos e enviamos o token
    if (user && user.isActive) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hora de validade

      await this.db.insert(passwordResetTokens).values({
        userId: user.id,
        email: user.email,
        token: resetToken,
        expiresAt,
        createdAt: new Date(),
      });

      if (this.mailService) {
        this.mailService
          .sendPasswordResetEmail(
            user.email,
            user.name || user.userid || 'Usuário',
            resetToken,
            context?.originUrl,
          )
          .then((res) => {
            this.auditService?.record({
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              action: 'PASSWORD_RESET_REQUESTED',
              category: 'AUTH',
              status: res.success ? 'SUCCESS' : 'FAILURE',
              ipAddress: context?.ipAddress,
              userAgent: context?.userAgent,
              details: res.success
                ? 'E-mail de redefinição de senha disparado com sucesso'
                : `Falha no envio SMTP: ${res.error}`,
            });
          })
          .catch((err) => {
            console.error(
              '[AuthService] Erro ao enviar e-mail de recuperação:',
              err?.message,
            );
          });
      } else {
        await this.auditService?.record({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          action: 'PASSWORD_RESET_REQUESTED',
          category: 'AUTH',
          status: 'SUCCESS',
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
          details: 'Token de redefinição de senha gerado',
        });
      }
    } else {
      await this.auditService?.record({
        userEmail: cleanId,
        action: 'PASSWORD_RESET_REQUESTED_UNKNOWN',
        category: 'AUTH',
        status: 'WARNING',
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details:
          'Tentativa de redefinição para identificador não localizado ou inativo',
      });
    }

    // Mensagem padronizada para prevenir user enumeration
    return {
      success: true,
      message:
        'Se as credenciais estiverem cadastradas, um e-mail com as instruções para redefinição foi enviado.',
    };
  }

  /**
   * Redefine a senha utilizando o token de recuperação
   */
  async resetPassword(
    token: string,
    newPass: string,
    context?: { ipAddress?: string; userAgent?: string },
  ) {
    await this.ensurePasswordResetTable();

    const cleanToken = token?.trim();
    if (!cleanToken) {
      throw new BadRequestException('Token de recuperação não informado.');
    }

    if (!newPass || newPass.trim().length < 6) {
      throw new BadRequestException(
        'A nova senha deve ter no mínimo 6 caracteres.',
      );
    }

    const [resetRecord] = await this.db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.token, cleanToken),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!resetRecord) {
      throw new BadRequestException(
        'Este link de redefinição é inválido ou já expirou. Por favor, solicite um novo link.',
      );
    }

    const hashedPassword = await hashPassword(newPass.trim());

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          password: hashedPassword,
        })
        .where(eq(users.id, resetRecord.userId));

      await tx
        .update(passwordResetTokens)
        .set({
          usedAt: new Date(),
        })
        .where(eq(passwordResetTokens.id, resetRecord.id));
    });

    await this.auditService?.record({
      userId: resetRecord.userId,
      userEmail: resetRecord.email,
      action: 'PASSWORD_RESET_COMPLETED',
      category: 'AUTH',
      status: 'SUCCESS',
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: 'Senha redefinida com sucesso via token de e-mail',
    });

    return {
      success: true,
      message: 'Senha alterada com sucesso! Você já pode realizar login.',
    };
  }
}
