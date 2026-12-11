import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { DB_CONNECTION } from '../db/db.provider';

describe('UsersService', () => {
  let service: UsersService;
  const mockDb: any = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.innerJoin.mockReturnThis();
    mockDb.where.mockReturnThis();
    mockDb.orderBy.mockResolvedValue([]);
    mockDb.limit.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: DB_CONNECTION, useValue: mockDb }],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should project only safe user columns (excluding password) in getUsers', async () => {
    await service.getUsers({ id: 'admin-1', isSuperAdmin: true });

    const selectArg = mockDb.select.mock.calls[0][0];
    expect(selectArg).toBeDefined();
    expect(selectArg).not.toHaveProperty('password');
    expect(selectArg).toHaveProperty('email');
    expect(selectArg).toHaveProperty('isActive');
  });

  it('should forbid deleting own account', async () => {
    await expect(
      service.deleteUser({ id: 'admin-1', isSuperAdmin: true }, 'admin-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('should forbid deactivating own account', async () => {
    await expect(
      service.toggleUserActive(
        { id: 'admin-1', isSuperAdmin: true },
        'admin-1',
        false,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
