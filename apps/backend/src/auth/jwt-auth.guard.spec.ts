import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard (Security Test)', () => {
  let guard: JwtAuthGuard;
  let jwtService: jest.Mocked<JwtService>;
  let db: any;
  let reflector: jest.Mocked<Reflector>;

  beforeEach(() => {
    JwtAuthGuard.clearCache();
    jwtService = {
      verifyAsync: jest.fn(),
    } as any;

    db = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn(),
    };

    reflector = {
      getAllAndOverride: jest.fn(),
    } as any;

    guard = new JwtAuthGuard(jwtService, db, reflector);
  });

  const mockContext = (
    url: string,
    path?: string,
    authHeader?: string,
    handler?: any,
    targetClass?: any,
  ): ExecutionContext => {
    const req = {
      url,
      path: path || url.split('?')[0],
      headers: authHeader ? { authorization: authHeader } : {},
    };
    return {
      switchToHttp: () => ({
        getRequest: () => req,
      }),
      getHandler: () => handler || (() => {}),
      getClass: () => targetClass || class {},
    } as any;
  };

  it('should ALLOW access when @Public() decorator is present', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const ctx = mockContext('/api/auth/login');
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('should REJECT unauthenticated requests when @Public() is not present', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const ctx = mockContext('/api/users');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should ALLOW valid JWT tokens and populate request.user', async () => {
    const ctx = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-123',
      email: 'test@nexus.com',
      isSuperAdmin: true,
    });
    db.where
      .mockReturnValueOnce(db)
      .mockResolvedValueOnce([{ name: 'Super Admin' }]);
    db.limit.mockResolvedValue([{ isActive: true }]);

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    const req = ctx.switchToHttp().getRequest();
    expect(req.user).toEqual({
      id: 'user-123',
      email: 'test@nexus.com',
      isSuperAdmin: true,
      isDisabled: false,
    });
  });

  it('should REJECT token when user is deactivated in database', async () => {
    const ctx = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-deactivated-456',
      email: 'test@nexus.com',
      isSuperAdmin: false,
    });
    db.where.mockReturnValueOnce(db);
    db.limit.mockResolvedValue([{ isActive: false }]);

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should verify token with secret from configuration', async () => {
    const ctx = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-123',
      email: 'test@nexus.com',
      isSuperAdmin: true,
    });
    db.where
      .mockReturnValueOnce(db)
      .mockResolvedValueOnce([{ name: 'Super Admin' }]);
    db.limit.mockResolvedValue([{ isActive: true }]);

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    expect(jwtService.verifyAsync).toHaveBeenCalledWith(
      'valid.jwt.token',
      expect.objectContaining({ secret: expect.any(String) }),
    );
  });

  it('should revalidate isSuperAdmin from database instead of trusting stale JWT claim', async () => {
    const ctx = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-demoted-789',
      email: 'demoted@nexus.com',
      isSuperAdmin: true,
    });
    db.where
      .mockReturnValueOnce(db)
      .mockResolvedValueOnce([{ name: 'Tutoria' }]);
    db.limit.mockResolvedValue([{ isActive: true }]);

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    const req = ctx.switchToHttp().getRequest();
    expect(req.user.isSuperAdmin).toBe(false);
  });

  it('should invalidate cached user state when clearCache is called', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-cached-1',
      email: 'cached@nexus.com',
      isSuperAdmin: true,
    });
    db.where
      .mockReturnValueOnce(db)
      .mockResolvedValueOnce([{ name: 'Super Admin' }])
      .mockReturnValueOnce(db);
    db.limit
      .mockResolvedValueOnce([{ isActive: true }])
      .mockResolvedValueOnce([{ isActive: false }]);

    const ctx1 = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    expect(await guard.canActivate(ctx1)).toBe(true);

    JwtAuthGuard.clearCache('user-cached-1');

    const ctx2 = mockContext(
      '/api/users',
      '/api/users',
      'Bearer valid.jwt.token',
    );
    await expect(guard.canActivate(ctx2)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
