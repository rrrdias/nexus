import { AvaSyncService } from './ava-sync.service';
import {
  extractMoodleDeferredReportId,
  resolveMoodleEadGradesUrls,
  resolveMoodleEadProgressUrls,
} from './moodle-sync-config';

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
    // 1) UPDATE ava_progress_report SET enrolment_status = 'Cancelado' (com guarda active_before), 2) INSERT INTO ava_consolidated_report ... ON CONFLICT DO UPDATE, 3) UPDATE tutoria_engajamento_aluno SET enrolment_status
    expect(db.execute).toHaveBeenCalledTimes(3);
    const firstSqlArg = JSON.stringify(db.execute.mock.calls[0][0]);
    expect(firstSqlArg).toContain('active_before');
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

  it('should migrate legacy EaD grades report ID 53 to 65 while preserving token and supporting explicit override', () => {
    const legacyGet =
      'https://avaead.unievangelica.edu.br/webservice/pluginfile.php/1/block_reports/def_report_json/53/dfr.json?token=abc123';
    const legacyAtt =
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&moodlewsrestformat=json&wsfunction=block_reports_queue_deferred_report&id=53';

    const migrated = resolveMoodleEadGradesUrls({
      MOODLE_EAD_GRADES_GET_URL: legacyGet,
      MOODLE_EAD_GRADES_ATT_URL: legacyAtt,
    } as NodeJS.ProcessEnv);

    expect(migrated.get).toBe(
      'https://avaead.unievangelica.edu.br/webservice/pluginfile.php/1/block_reports/def_report_json/65/dfr.json?token=abc123',
    );
    expect(migrated.att).toBe(
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&moodlewsrestformat=json&wsfunction=block_reports_queue_deferred_report&id=65',
    );
    expect(extractMoodleDeferredReportId(migrated.get)).toBe('65');
    expect(extractMoodleDeferredReportId(migrated.att)).toBe('65');

    const futureGet =
      'https://avaead.unievangelica.edu.br/webservice/pluginfile.php/1/block_reports/def_report_json/70/dfr.json?token=abc123';
    const futureAtt =
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&moodlewsrestformat=json&wsfunction=block_reports_queue_deferred_report&id=70';

    const preserved = resolveMoodleEadGradesUrls({
      MOODLE_EAD_GRADES_GET_URL: futureGet,
      MOODLE_EAD_GRADES_ATT_URL: futureAtt,
    } as NodeJS.ProcessEnv);
    expect(preserved.get).toBe(futureGet);
    expect(preserved.att).toBe(futureAtt);

    const overridden = resolveMoodleEadGradesUrls({
      MOODLE_EAD_GRADES_GET_URL: legacyGet,
      MOODLE_EAD_GRADES_ATT_URL: legacyAtt,
      MOODLE_EAD_GRADES_REPORT_ID: '72',
    } as NodeJS.ProcessEnv);
    expect(overridden.get).toContain(
      '/def_report_json/72/dfr.json?token=abc123',
    );
    expect(overridden.att).toContain('&id=72');
  });

  it('should isolate Redis cooldown keys by Moodle report ID so legacy ID 53 does not block ID 65', async () => {
    const store = new Map<string, number>([
      ['moodle:att:cooldown:ead_notas:53', Date.now()],
    ]);
    const mockCache: any = {
      get: jest.fn(async (key: string) => store.get(key) ?? null),
      set: jest.fn(async (key: string, val: number) => {
        store.set(key, val);
      }),
    };
    const serviceWithCache = new AvaSyncService(db, mockCache);
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as any;

    const triggered = await serviceWithCache.triggerMoodleUpdate(
      'ead',
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&id=65',
      'Notas',
    );

    expect(triggered).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCache.set).toHaveBeenCalledWith(
      'moodle:att:cooldown:ead_notas:65',
      expect.any(Number),
      7200,
    );
  });

  it('should migrate legacy EaD progress report ID 48 to 66 while preserving token and supporting explicit override', () => {
    const legacyGet =
      'https://avaead.unievangelica.edu.br/webservice/pluginfile.php/1/block_reports/def_report_json/48/dfr.json?token=abc123';
    const legacyAtt =
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&moodlewsrestformat=json&wsfunction=block_reports_queue_deferred_report&id=48';

    const migrated = resolveMoodleEadProgressUrls({
      MOODLE_EAD_PROGRESS_GET_URL: legacyGet,
      MOODLE_EAD_PROGRESS_ATT_URL: legacyAtt,
    } as NodeJS.ProcessEnv);

    expect(migrated.get).toBe(
      'https://avaead.unievangelica.edu.br/webservice/pluginfile.php/1/block_reports/def_report_json/66/dfr.json?token=abc123',
    );
    expect(migrated.att).toBe(
      'https://avaead.unievangelica.edu.br/webservice/rest/server.php?wstoken=abc123&moodlewsrestformat=json&wsfunction=block_reports_queue_deferred_report&id=66',
    );
    expect(extractMoodleDeferredReportId(migrated.get)).toBe('66');
    expect(extractMoodleDeferredReportId(migrated.att)).toBe('66');

    const overridden = resolveMoodleEadProgressUrls({
      MOODLE_EAD_PROGRESS_GET_URL: legacyGet,
      MOODLE_EAD_PROGRESS_ATT_URL: legacyAtt,
      MOODLE_EAD_PROGRESS_REPORT_ID: '75',
    } as NodeJS.ProcessEnv);
    expect(overridden.get).toContain(
      '/def_report_json/75/dfr.json?token=abc123',
    );
    expect(overridden.att).toContain('&id=75');
  });

  it('should map academic grades unit slugs and sync only matching Moodle grades sources', async () => {
    const prevEnv = {
      MOODLE_UNI_GRADES_GET_URL: process.env.MOODLE_UNI_GRADES_GET_URL,
      MOODLE_UNIEGO_GRADES_GET_URL: process.env.MOODLE_UNIEGO_GRADES_GET_URL,
      MOODLE_RAIZES_GRADES_GET_URL: process.env.MOODLE_RAIZES_GRADES_GET_URL,
      MOODLE_EEFN_GRADES_GET_URL: process.env.MOODLE_EEFN_GRADES_GET_URL,
      MOODLE_EAD_GRADES_GET_URL: process.env.MOODLE_EAD_GRADES_GET_URL,
      MOODLE_POS_GRADES_GET_URL: process.env.MOODLE_POS_GRADES_GET_URL,
    };

    try {
      process.env.MOODLE_UNI_GRADES_GET_URL = 'https://moodle/uni/grades.json';
      process.env.MOODLE_UNIEGO_GRADES_GET_URL =
        'https://moodle/uniego/grades.json';
      process.env.MOODLE_RAIZES_GRADES_GET_URL =
        'https://moodle/raizes/grades.json';
      process.env.MOODLE_EEFN_GRADES_GET_URL =
        'https://moodle/eefn/grades.json';
      process.env.MOODLE_EAD_GRADES_GET_URL = 'https://moodle/ead/grades.json';
      process.env.MOODLE_POS_GRADES_GET_URL = 'https://moodle/pos/grades.json';

      const syncSpy = jest
        .spyOn(service, 'syncGrades')
        .mockResolvedValue({ source: 'mock', status: 'success' } as any);

      const raizesRes = await service.syncGradesForAcademicUnit('raizes');
      expect(raizesRes.syncedUnits).toEqual(['raizes']);
      expect(syncSpy).toHaveBeenCalledWith(
        'raizes',
        'https://moodle/raizes/grades.json',
        undefined,
        undefined,
      );

      syncSpy.mockClear();
      const florenceRes = await service.syncGradesForAcademicUnit('florence');
      expect(florenceRes.syncedUnits).toEqual(['eefn']);
      expect(syncSpy).toHaveBeenCalledWith(
        'eefn',
        'https://moodle/eefn/grades.json',
        undefined,
        undefined,
      );

      syncSpy.mockClear();
      const allUnitsRes = await service.syncGradesForAcademicUnit();
      expect(allUnitsRes.syncedUnits).toEqual([
        'uni',
        'uniego',
        'raizes',
        'eefn',
      ]);
      expect(syncSpy).toHaveBeenCalledTimes(4);
    } finally {
      for (const [key, val] of Object.entries(prevEnv)) {
        if (val === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = val;
        }
      }
    }
  });
});
