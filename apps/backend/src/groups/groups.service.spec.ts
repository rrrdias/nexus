import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { GroupsService } from './groups.service';
import { DB_CONNECTION } from '../db/db.provider';

describe('GroupsService', () => {
  let service: GroupsService;
  const mockDb: any = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    limit: jest.fn(),
    delete: jest.fn().mockReturnThis(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.where.mockReturnThis();
    mockDb.limit.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [GroupsService, { provide: DB_CONNECTION, useValue: mockDb }],
    }).compile();

    service = module.get<GroupsService>(GroupsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should forbid renaming the Super Admin group', async () => {
    mockDb.limit.mockResolvedValueOnce([{ id: 'grp-sa', name: 'Super Admin' }]);

    await expect(
      service.updateGroup(
        { id: 'admin-1', isSuperAdmin: true },
        'grp-sa',
        'Outro Nome',
        'desc',
        [],
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('should forbid deleting the Super Admin group', async () => {
    mockDb.limit.mockResolvedValueOnce([{ id: 'grp-sa', name: 'Super Admin' }]);

    await expect(
      service.deleteGroup({ id: 'admin-1', isSuperAdmin: true }, 'grp-sa'),
    ).rejects.toThrow(BadRequestException);
  });
});
