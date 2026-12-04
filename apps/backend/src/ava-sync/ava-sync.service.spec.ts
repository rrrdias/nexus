import { AvaSyncService } from './ava-sync.service';

describe('AvaSyncService (Moodle Sync & Deduplication)', () => {
  let service: AvaSyncService;
  let db: any;

  beforeEach(() => {
    db = {
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      onConflictDoUpdate: jest.fn().mockResolvedValue({}),
    };

    service = new AvaSyncService(db);
  });

  it('should deduplicate progress items using fallback studentKey without collisions', async () => {
    const mockItems = [
      {
        aluno_id: '101',
        matricula: 'M101',
        curso: 'Direito',
        progresso_total: '50',
      },
      {
        aluno_id: '101',
        matricula: 'M101',
        curso: 'Direito',
        progresso_total: '60',
      }, // Duplicate of student 101 in same course
      {
        aluno_id: '',
        matricula: 'M102',
        curso: 'Direito',
        progresso_total: '70',
      }, // Student with empty aluno_id but valid matricula
    ];

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: jest.fn().mockResolvedValue(JSON.stringify(mockItems)),
    }) as any;

    const result = await service.syncProgress(
      'ead',
      'http://fake-url/progress',
      undefined,
    );

    expect(result.status).toBe('success');
    expect(db.values).toHaveBeenCalled();
    const insertedItems = db.values.mock.calls[0][0];
    expect(insertedItems).toHaveLength(2); // 2 distinct students
    expect(insertedItems[0].alunoId).toBe('101');
    expect(insertedItems[1].alunoId).toBe('M102');
  });

  it('should mark unreturned progress records as Cancelado and update consolidated snapshot without deleting history', async () => {
    db.execute = jest.fn().mockResolvedValue([]);

    const mockItems = [
      {
        aluno_id: '201',
        matricula: 'M201',
        curso: 'Engenharia',
        progresso_total: '80',
      },
    ];

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: jest.fn().mockResolvedValue(JSON.stringify(mockItems)),
    }) as any;

    const result = await service.syncProgress(
      'ead',
      'http://fake-url/progress',
      undefined,
    );

    expect(result.status).toBe('success');
    // 1) UPDATE ava_progress_report SET enrolment_status = 'Cancelado', 2) INSERT INTO ava_consolidated_report ... ON CONFLICT DO UPDATE, 3) UPDATE tutoria_engajamento_aluno SET enrolment_status
    expect(db.execute).toHaveBeenCalledTimes(3);
  });

  it('should enforce 2h distributed cooldown via CacheService on triggerMoodleUpdate', async () => {
    const mockCache: any = {
      get: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(Date.now()),
      set: jest.fn().mockResolvedValue(undefined),
    };
    const serviceWithCache = new AvaSyncService(db, mockCache);
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as any;

    const first = await serviceWithCache.triggerMoodleUpdate(
      'ead',
      'http://fake-moodle/att',
      'Notas',
    );
    expect(first).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCache.set).toHaveBeenCalledWith(
      'moodle:att:cooldown:ead_notas',
      expect.any(Number),
      7200,
    );

    // Simula outra instância (mapa em memória vazio) lendo o cooldown do Redis
    const anotherInstance = new AvaSyncService(db, mockCache);
    const second = await anotherInstance.triggerMoodleUpdate(
      'ead',
      'http://fake-moodle/att',
      'Notas',
    );
    expect(second).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should skip automatic cron outside production unless ENABLE_AVA_SYNC_CRON=true', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevEnableCron = process.env.ENABLE_AVA_SYNC_CRON;
    try {
      process.env.NODE_ENV = 'development';
      delete process.env.ENABLE_AVA_SYNC_CRON;
      const syncGradesSpy = jest.spyOn(service, 'syncGrades');
      const syncProgressSpy = jest.spyOn(service, 'syncProgress');

      await service.handleScheduledAvaSync();

      expect(syncGradesSpy).not.toHaveBeenCalled();
      expect(syncProgressSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevEnableCron === undefined) {
        delete process.env.ENABLE_AVA_SYNC_CRON;
      } else {
        process.env.ENABLE_AVA_SYNC_CRON = prevEnableCron;
      }
    }
  });
});
