import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import * as passwordUtil from '../users/password.util';
import * as oidcJwksUtil from './oidc-jwks.util';

describe('AuthService (RBAC and Login Test)', () => {
  let service: AuthService;
  let db: any;
  let jwtService: any;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    const queryBuilder: any = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      onConflictDoNothing: jest.fn().mockResolvedValue([]),
      execute: jest.fn().mockResolvedValue([]),
    };

    db = queryBuilder;

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed.jwt.token'),
    };

    service = new AuthService(db, jwtService);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('should authenticate user and set isSuperAdmin TRUE when in Super Admin group', async () => {
    jest.spyOn(passwordUtil, 'verifyPassword').mockResolvedValue(true);

    // Mock find user (where returns queryBuilder, limit returns array)
    db.limit.mockResolvedValueOnce([
      {
        id: 'u1',
        name: 'Admin User',
        email: 'admin@unievangelica.edu.br',
        password: '$2a$10$hashedpassword',
        isActive: true,
      },
    ]);

    // Mock find user groups (second query where does not have limit)
    db.where.mockReturnValueOnce(db).mockResolvedValueOnce([
      {
        user_group: { userId: 'u1', groupId: 'g1' },
        group: { id: 'g1', name: 'Super Admin' },
      },
    ]);

    const res = await service.login('admin@unievangelica.edu.br', 'senha123');
    expect(res.access_token).toBe('signed.jwt.token');
    expect(res.user.isSuperAdmin).toBe(true);
    expect(res.user.groups).toContain('Super Admin');
  });

  it('should authenticate user and set isSuperAdmin FALSE when NOT in Super Admin group, even if special email', async () => {
    jest.spyOn(passwordUtil, 'verifyPassword').mockResolvedValue(true);

    // Mock find user with previous hardcoded email
    db.limit.mockResolvedValueOnce([
      {
        id: 'u2',
        name: 'Regular User',
        email: 'rrrdias25@gmail.com',
        password: '$2a$10$hashedpassword',
        isActive: true,
      },
    ]);

    // Mock groups without Super Admin
    db.where.mockReturnValueOnce(db).mockResolvedValueOnce([
      {
        user_group: { userId: 'u2', groupId: 'g2' },
        group: { id: 'g2', name: 'Coordenadores' },
      },
    ]);

    const res = await service.login('rrrdias25@gmail.com', 'senha123');
    expect(res.access_token).toBe('signed.jwt.token');
    expect(res.user.isSuperAdmin).toBe(false);
    expect(res.user.groups).toEqual(['Coordenadores']);
  });

  it('should REJECT invalid password', async () => {
    jest.spyOn(passwordUtil, 'verifyPassword').mockResolvedValue(false);

    db.limit.mockResolvedValueOnce([
      {
        id: 'u1',
        email: 'admin@unievangelica.edu.br',
        password: '$2a$10$hashedpassword',
        isActive: true,
      },
    ]);

    await expect(
      service.login('admin@unievangelica.edu.br', 'wrongpass'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should refresh token for an active user and return updated groups', async () => {
    db.limit.mockResolvedValueOnce([
      {
        id: 'u1',
        name: 'Admin User',
        email: 'admin@unievangelica.edu.br',
        image: null,
        isActive: true,
      },
    ]);

    db.where.mockReturnValueOnce(db).mockResolvedValueOnce([
      {
        user_group: { userId: 'u1', groupId: 'g1' },
        group: { id: 'g1', name: 'Super Admin' },
      },
    ]);

    const res = await service.refreshToken('u1');
    expect(res.access_token).toBe('signed.jwt.token');
    expect(res.user.isSuperAdmin).toBe(true);
    expect(res.user.groups).toEqual(['Super Admin']);
  });

  it('should REJECT refresh token when user is inactive or not found', async () => {
    db.limit.mockResolvedValueOnce([
      {
        id: 'u3',
        email: 'inactive@unievangelica.edu.br',
        isActive: false,
      },
    ]);

    await expect(service.refreshToken('u3')).rejects.toThrow(
      UnauthorizedException,
    );

    db.limit.mockResolvedValueOnce([]);
    await expect(service.refreshToken('missing')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should REJECT password login for SSO-only accounts without local password', async () => {
    db.limit.mockResolvedValueOnce([
      {
        id: 'u-sso-1',
        name: 'SSO User',
        email: 'sso@aee.edu.br',
        password: null,
        authProvider: 'authentik',
        isActive: true,
      },
    ]);

    await expect(service.login('sso@aee.edu.br', 'qualquer')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  describe('loginWithAuthentik', () => {
    beforeEach(() => {
      process.env.AUTH_AUTHENTIK_ISSUER =
        'http://localhost:9000/application/o/nexus/';
      process.env.AUTH_AUTHENTIK_ID = 'nexus-client-id';
    });

    it('should link existing active user, sync matching Authentik groups additively, and return JWT', async () => {
      jest.spyOn(oidcJwksUtil, 'verifyOidcIdToken').mockResolvedValue({
        sub: 'ak-sub-1',
        iss: 'http://localhost:9000/application/o/nexus/',
        aud: 'nexus-client-id',
        exp: Math.floor(Date.now() / 1000) + 300,
        email: 'tutor@aee.edu.br',
        name: 'Tutor Silva',
        preferred_username: 'tutor.silva',
        groups: ['Nexus - Tutoria'],
      });

      // 1) select candidates -> limit()
      db.limit.mockResolvedValueOnce([
        {
          id: 'u-existing',
          name: 'Tutor Silva',
          email: 'tutor@aee.edu.br',
          image: null,
          password: null,
          externalId: null,
          authProvider: 'local',
          isActive: true,
          userid: 'tutor.silva',
        },
      ]);

      // 2) update().set().where() -> resolve
      // 3) select().from(groups) -> resolve when awaiting from(groups)
      // 4) select().from(userGroups).innerJoin().where() -> resolve
      db.from
        .mockReturnValueOnce(db) // candidates
        .mockResolvedValueOnce([
          { id: 'grp-tutoria', name: 'Tutoria' },
          { id: 'grp-admin', name: 'Super Admin' },
        ]) // allNexusGroups
        .mockReturnValueOnce(db); // adminGroups

      db.where
        .mockReturnValueOnce(db) // candidates where (chains to limit)
        .mockResolvedValueOnce([]) // update user where
        .mockResolvedValueOnce([
          {
            user_group: { userId: 'u-existing', groupId: 'grp-tutoria' },
            group: { id: 'grp-tutoria', name: 'Tutoria' },
          },
        ]);

      const res = await service.loginWithAuthentik('valid.id.token');

      expect(res.access_token).toBe('signed.jwt.token');
      expect(res.user).toMatchObject({
        id: 'u-existing',
        email: 'tutor@aee.edu.br',
        isSuperAdmin: false,
        groups: ['Tutoria'],
        authProvider: 'authentik',
      });
      expect(db.insert).toHaveBeenCalled();
      expect(db.onConflictDoNothing).toHaveBeenCalled();
    });

    it('should provision a new user via JIT when not found in Nexus database', async () => {
      jest.spyOn(oidcJwksUtil, 'verifyOidcIdToken').mockResolvedValue({
        sub: 'ak-sub-new',
        iss: 'http://localhost:9000/application/o/nexus/',
        aud: 'nexus-client-id',
        exp: Math.floor(Date.now() / 1000) + 300,
        email: 'novo.usuario@aee.edu.br',
        name: 'Novo Usuário',
        preferred_username: 'novo.usuario',
      });

      // 1) select candidates -> []
      // 2) select existing userid -> []
      db.limit.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      db.values.mockResolvedValueOnce([]); // insert user
      db.where
        .mockReturnValueOnce(db) // candidates
        .mockReturnValueOnce(db) // existing userid
        .mockResolvedValueOnce([]); // adminGroups

      const res = await service.loginWithAuthentik('valid.id.token');

      expect(res.access_token).toBe('signed.jwt.token');
      expect(res.user.email).toBe('novo.usuario@aee.edu.br');
      expect(res.user.authProvider).toBe('authentik');
      expect(res.user.groups).toEqual([]);
      expect(db.values).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'novo.usuario@aee.edu.br',
          externalId: 'ak-sub-new',
          authProvider: 'authentik',
          password: null,
          isActive: true,
        }),
      );
    });

    it('should reject inactive users during Authentik SSO login', async () => {
      jest.spyOn(oidcJwksUtil, 'verifyOidcIdToken').mockResolvedValue({
        sub: 'ak-sub-inactive',
        iss: 'http://localhost:9000/application/o/nexus/',
        aud: 'nexus-client-id',
        exp: Math.floor(Date.now() / 1000) + 300,
        email: 'inativo@aee.edu.br',
      });

      db.limit.mockResolvedValueOnce([
        {
          id: 'u-inactive',
          name: 'Inativo',
          email: 'inativo@aee.edu.br',
          isActive: false,
        },
      ]);

      await expect(
        service.loginWithAuthentik('valid.id.token'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
