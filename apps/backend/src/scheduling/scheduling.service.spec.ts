import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SchedulingService, formatExamDatePtBr } from './scheduling.service';

describe('SchedulingService (createOption stability test, RBAC, Periods & Profile)', () => {
  let service: SchedulingService;
  let db: any;
  let mailService: any;
  let queryResult: any;

  beforeEach(() => {
    queryResult = [];

    const queryBuilder: any = {
      select: jest.fn().mockReturnThis(),
      selectDistinct: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockImplementation(() => queryBuilder),
      groupBy: jest.fn().mockReturnThis(),
      as: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockImplementation(() => Promise.resolve(queryResult)),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      returning: jest.fn(),
      transaction: jest.fn().mockImplementation((cb) => cb(queryBuilder)),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      then: (resolve: any) => resolve(queryResult),
    };

    db = queryBuilder;
    mailService = {
      sendSchedulingConfirmation: jest
        .fn()
        .mockResolvedValue({ success: true }),
    };
    service = new SchedulingService(db, undefined, mailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should split slots into exact 30-min intervals when duration is divisible by 30', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);
    db.returning.mockResolvedValue([
      {
        id: 'opt-1',
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '08:00:00',
        horaFim: '08:30:00',
        vagas: 20,
      },
      {
        id: 'opt-2',
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '08:30:00',
        horaFim: '09:00:00',
        vagas: 20,
      },
      {
        id: 'opt-3',
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '09:00:00',
        horaFim: '09:30:00',
        vagas: 20,
      },
      {
        id: 'opt-4',
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '09:30:00',
        horaFim: '10:00:00',
        vagas: 20,
      },
    ]);

    const result = await service.createOption({
      localId: 'local-1',
      data: '2026-09-01',
      horaInicio: '08:00',
      horaFim: '10:00',
      vagas: 20,
    });

    expect(result).toHaveLength(4);
    expect(db.values).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ hora: '08:00:00' }),
        expect.objectContaining({ hora: '08:30:00' }),
        expect.objectContaining({ hora: '09:00:00' }),
        expect.objectContaining({ hora: '09:30:00' }),
      ]),
    );
  });

  it('should REJECT invalid time formats immediately without hanging (Anti-DoS)', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);

    await expect(
      service.createOption({
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: 'invalid_time',
        horaFim: '10:00',
        vagas: 25,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should REJECT when horaFim is earlier than horaInicio without hanging', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);

    await expect(
      service.createOption({
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '10:00',
        horaFim: '08:00',
        vagas: 25,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should REJECT when interval is less than 30 minutes', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);

    await expect(
      service.createOption({
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '08:00',
        horaFim: '08:15',
        vagas: 25,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should REJECT when minutes are not multiples of 30 minutes', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);

    await expect(
      service.createOption({
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '08:15',
        horaFim: '09:00',
        vagas: 25,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should REJECT intervals that are NOT exact multiples of 30 minutes', async () => {
    db.limit.mockResolvedValue([{ id: 'local-1', nome: 'Campus Anápolis' }]);

    await expect(
      service.createOption({
        localId: 'local-1',
        data: '2026-09-01',
        horaInicio: '08:00',
        horaFim: '08:45',
        vagas: 20,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should ALLOW admin action for Super Admin', async () => {
    await expect(
      service.assertSchedulingAdminAccess({ id: 'u1', isSuperAdmin: true }),
    ).resolves.not.toThrow();
  });

  it('should REJECT admin action for unauthorized user', async () => {
    db.limit.mockResolvedValue([]);
    await expect(
      service.assertSchedulingAdminAccess({ id: 'u2', isSuperAdmin: false }),
    ).rejects.toThrow(ForbiddenException);
  });

  describe('Fase 3: getPeriods()', () => {
    it('should aggregate distinct periods from academic, ava and bookings tables and sort descending', async () => {
      queryResult = [
        { periodo: '2025-1' },
        { periodo: '2026-2' },
        { periodo: '2026-1' },
      ];

      const periods = await service.getPeriods();
      expect(periods).toEqual(['2026-2', '2026-1', '2025-1']);
    });
  });

  describe('Fase 2: getStudentProfile()', () => {
    it('should return profile from AVA progress report when student has records', async () => {
      queryResult = [
        {
          aluno: 'Maria Silva',
          usuario: 'maria.silva@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Direito Civil I',
        },
        {
          aluno: 'Maria Silva',
          usuario: 'maria.silva@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Direito Penal I',
        },
      ];

      const profile = await service.getStudentProfile('2026001', '2026-1');
      expect(profile.nome).toBe('Maria Silva');
      expect(profile.email).toBe('maria.silva@nexus.edu.br');
      expect(profile.disciplinas).toHaveLength(2);
      expect(profile.totalDisciplinas).toBe(2);
    });

    it('should fallback to Lyceum academic tables when AVA report has no records', async () => {
      // First query (AVA) returns empty array
      let callCount = 0;
      db.then = (resolve: any) => {
        callCount++;
        if (callCount === 1) {
          // AVA query
          return resolve([]);
        } else {
          // academicMatricula join academicTurma
          return resolve([
            { nomeDisciplina: 'Cálculo I', disciplina: 'MAT101', turma: 'T1' },
            {
              nomeDisciplina: 'Álgebra Linear',
              disciplina: 'MAT102',
              turma: 'T2',
            },
          ]);
        }
      };

      db.limit.mockResolvedValue([
        {
          id: 'discente-uuid-1',
          matricula: '2026002',
          nome: 'Carlos',
          sobrenome: 'Souza',
          nomeSocial: null,
          email: 'carlos.souza@nexus.edu.br',
          telefone: '62988887777',
        },
      ]);

      const profile = await service.getStudentProfile('2026002', '2026-1');
      expect(profile.nome).toBe('Carlos Souza');
      expect(profile.matricula).toBe('2026002');
      expect(profile.disciplinas).toEqual(['Cálculo I', 'Álgebra Linear']);
      expect(profile.totalDisciplinas).toBe(2);
    });

    it('should throw NotFoundException when student is not found in AVA or Lyceum', async () => {
      queryResult = [];
      db.limit.mockResolvedValue([]);

      await expect(
        service.getStudentProfile('9999999', '2026-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should REJECT students from non-EaD AVA institutions (uni, uniego, raizes, eefn)', async () => {
      queryResult = [
        {
          sourceInstitution: 'uniego',
          aluno: 'Adriel Miranda',
          usuario: 'adriel@nexus.edu.br',
          userPhone1: '62999991111',
          curso: 'Anatomia Humana',
          subcategoria: 'REGULARES',
        },
      ];

      await expect(
        service.getStudentProfile('G2610162', '2026-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should filter only REGULARES disciplines when subcategoria is populated', async () => {
      queryResult = [
        {
          sourceInstitution: 'ead',
          aluno: 'Maria Silva',
          usuario: 'maria.silva@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Direito Civil I',
          subcategoria: 'REGULARES',
        },
        {
          sourceInstitution: 'ead',
          aluno: 'Maria Silva',
          usuario: 'maria.silva@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Projeto de Extensão I',
          subcategoria: 'EXTENSÃO',
        },
        {
          sourceInstitution: 'ead',
          aluno: 'Maria Silva',
          usuario: 'maria.silva@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Ambientação EaD',
          subcategoria: 'AMBIENTAÇÃO',
        },
      ];

      const profile = await service.getStudentProfile('2026001', '2026-1');
      expect(profile.disciplinas).toEqual(['Direito Civil I']);
      expect(profile.totalDisciplinas).toBe(1);
      expect(profile.modalidade).toBe('Graduação EaD');
      expect(profile.categoria).toBe('REGULARES');
    });

    it('should exclude suspended/inactive enrollments (enrolmentStatus = "Suspenso") from AVA report', async () => {
      queryResult = [
        {
          sourceInstitution: 'ead',
          aluno: 'Cláudio Pereira',
          usuario: 'claudio@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Matemática Financeira',
          subcategoria: 'REGULARES',
          enrolmentStatus: 'Ativo',
        },
        {
          sourceInstitution: 'ead',
          aluno: 'Cláudio Pereira',
          usuario: 'claudio@nexus.edu.br',
          userPhone1: '62999998888',
          curso: 'Comportamento Humano e Organizacional',
          subcategoria: 'REGULARES',
          enrolmentStatus: 'Suspenso',
        },
      ];

      const profile = await service.getStudentProfile('D2620114', '2026-2');
      expect(profile.disciplinas).toEqual(['Matemática Financeira']);
      expect(profile.totalDisciplinas).toBe(1);
    });

    it('should REJECT when EaD student only has non-REGULARES disciplines', async () => {
      queryResult = [
        {
          sourceInstitution: 'ead',
          aluno: 'João Silva',
          usuario: 'joao@nexus.edu.br',
          userPhone1: '62999990000',
          curso: 'Estágio Supervisionado I',
          subcategoria: 'ESTÁGIO',
        },
      ];

      await expect(
        service.getStudentProfile('2026009', '2026-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should REJECT Lyceum students with non-EaD/SEMI short turno codes (NOT, MAT, VES, POS) or non-EaD/SEMI cursoInstituicao', async () => {
      queryResult = [];
      db.limit.mockResolvedValue([
        {
          id: 'discente-presencial-1',
          matricula: '2310154',
          nome: 'Lucas',
          sobrenome: 'Almeida',
          turno: 'NOT',
          cursoInstituicao: 'UniEVANGÉLICA',
        },
      ]);

      await expect(
        service.getStudentProfile('2310154', '2026-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should ALLOW Semipresencial (-SEMI) courses in AVA ead institution', async () => {
      queryResult = [
        {
          sourceInstitution: 'ead',
          aluno: 'Aluno Semi',
          usuario: 'semi@nexus.edu.br',
          userPhone1: '62999990000',
          curso: 'BROMATOLOGIA E TECNOLOGIA DE ALIMENTOS – M128T01-SEMI20262',
          cursoPerfil: 'Farmácia - SEMI',
          subcategoria: null,
        },
      ];

      const profile = await service.getStudentProfile('D2520144', '2026-2');
      expect(profile.disciplinas).toEqual([
        'BROMATOLOGIA E TECNOLOGIA DE ALIMENTOS – M128T01-SEMI20262',
      ]);
      expect(profile.totalDisciplinas).toBe(1);
    });
  });

  describe('Fase 4: getAttendanceList()', () => {
    it('should return formatted attendance list with start/end time and student names', async () => {
      queryResult = [
        {
          id: 'b-1',
          matricula: '2026001',
          descricao: 'Direito Penal;Direito Civil',
          status: 'ativo',
          periodo: '2026-1',
          data: '2026-09-01',
          hora: '08:00:00',
          localId: 'local-1',
          localNome: 'Campus Central',
          localEndereco: 'Rua 1, 100',
          studentName: 'Ana Silva',
          studentEmail: 'ana@nexus.edu.br',
          acNomeSocial: null,
          acNome: null,
          acSobrenome: null,
          acEmail: null,
          acUsuario: null,
        },
      ];

      const list = await service.getAttendanceList({
        localId: 'local-1',
        data: '2026-09-01',
        periodo: '2026-1',
      });

      expect(list).toHaveLength(1);
      expect(list[0]).toEqual({
        id: 'b-1',
        matricula: '2026001',
        studentName: 'Ana Silva',
        studentEmail: 'ana@nexus.edu.br',
        localNome: 'Campus Central',
        localEndereco: 'Rua 1, 100',
        data: '2026-09-01',
        horaInicio: '08:00',
        horaFim: '09:00',
        disciplinas: ['Direito Penal', 'Direito Civil'],
        totalDisciplinas: 2,
        status: 'ativo',
        periodo: '2026-1',
      });
    });
  });

  describe('Fase 5: rescheduleStudentBooking() vacancy restoration', () => {
    it('should restore old slot vacancies BEFORE reading and decrementing new overlapping slots', async () => {
      // Simulate in-memory slots table where student currently occupies 08:00 and 08:30 (vagas = 9)
      // and 09:00 is free (vagas = 10). Student reschedules from 08:00 to 08:30 (occupying 08:30 and 09:00).
      const slotsDb: Record<string, any> = {
        'slot-0800': {
          id: 'slot-0800',
          localId: 'local-1',
          data: new Date('2099-11-20T00:00:00Z'),
          hora: '08:00:00',
          vagas: 9,
          status: true,
        },
        'slot-0830': {
          id: 'slot-0830',
          localId: 'local-1',
          data: new Date('2099-11-20T00:00:00Z'),
          hora: '08:30:00',
          vagas: 9,
          status: true,
        },
        'slot-0900': {
          id: 'slot-0900',
          localId: 'local-1',
          data: new Date('2099-11-20T00:00:00Z'),
          hora: '09:00:00',
          vagas: 10,
          status: true,
        },
      };

      jest.spyOn(service, 'getStudentProfile').mockResolvedValue({
        matricula: '2026001',
        nome: 'Maria Silva',
        email: 'maria@nexus.edu.br',
        telefone: '62999998888',
        modalidade: 'Graduação EaD',
        categoria: 'REGULARES',
        disciplinas: ['Direito Civil I', 'Direito Penal I'],
        totalDisciplinas: 2,
      });

      let forUpdateCall = 0;
      let limitCall = 0;
      let pendingVagasUpdate: number | null = null;

      db.for = jest.fn().mockImplementation(() => {
        forUpdateCall++;
        if (forUpdateCall === 1) {
          // 1. Lock booking
          return Promise.resolve([
            {
              id: 'booking-1',
              matricula: '2026001',
              opcaoId: 'slot-0800',
              descricao: 'Direito Civil I;Direito Penal I',
              status: 'ativo',
              periodo: '2026-2',
              data: new Date('2099-11-20T00:00:00Z'),
            },
          ]);
        }
        if (forUpdateCall === 2) {
          // 2. Lock oldSlots (08:00 and 08:30)
          return Promise.resolve([
            { ...slotsDb['slot-0800'] },
            { ...slotsDb['slot-0830'] },
          ]);
        }
        // 3. Lock newSlots (08:30 and 09:00) - reads updated slotsDb!
        return Promise.resolve([
          { ...slotsDb['slot-0830'] },
          { ...slotsDb['slot-0900'] },
        ]);
      });

      db.limit = jest.fn().mockImplementation(() => {
        limitCall++;
        if (limitCall === 1) {
          // newOpcao
          return Promise.resolve([{ ...slotsDb['slot-0830'] }]);
        }
        if (limitCall === 2) {
          // oldOpcao
          return Promise.resolve([{ ...slotsDb['slot-0800'] }]);
        }
        // localRecord
        return Promise.resolve([{ id: 'local-1', nome: 'Polo Anápolis' }]);
      });

      let updateOrder = 0;
      const updateTargets = [
        'slot-0800',
        'slot-0830',
        'slot-0830',
        'slot-0900',
      ];
      db.set = jest.fn().mockImplementation((payload: any) => {
        if (typeof payload.vagas === 'number') {
          pendingVagasUpdate = payload.vagas;
          const targetId = updateTargets[updateOrder++];
          if (targetId && slotsDb[targetId]) {
            slotsDb[targetId].vagas = pendingVagasUpdate;
          }
        }
        return db;
      });

      db.returning = jest.fn().mockResolvedValue([
        {
          id: 'booking-1',
          matricula: '2026001',
          opcaoId: 'slot-0830',
          status: 'ativo',
          periodo: '2026-2',
        },
      ]);

      await service.rescheduleStudentBooking(
        'booking-1',
        '2026001',
        'slot-0830',
        '2026-2',
      );

      // 08:00 was released: 9 -> 10
      expect(slotsDb['slot-0800'].vagas).toBe(10);
      // 08:30 was released (9 -> 10) AND then consumed (10 -> 9), NOT 8!
      expect(slotsDb['slot-0830'].vagas).toBe(9);
      // 09:00 was consumed: 10 -> 9
      expect(slotsDb['slot-0900'].vagas).toBe(9);
      expect(mailService.sendSchedulingConfirmation).toHaveBeenCalledWith(
        'maria@nexus.edu.br',
        expect.objectContaining({
          matricula: '2026001',
          data: '20/11/2099',
          isReschedule: true,
        }),
      );
    });
  });

  describe('formatExamDatePtBr', () => {
    it('should format UTC midnight dates strictly in pt-BR without timezone backward shift', () => {
      // 19/12/2026 UTC midnight would shift to 18/12 without UTC timezone
      const utcMidnight = new Date('2026-12-19T00:00:00.000Z');
      expect(formatExamDatePtBr(utcMidnight)).toBe('19/12/2026');

      expect(formatExamDatePtBr('2026-12-19')).toBe('19/12/2026');
      expect(formatExamDatePtBr('2026-12-19T00:00:00.000Z')).toBe('19/12/2026');
      expect(formatExamDatePtBr('2026-12-19 00:00:00')).toBe('19/12/2026');
      expect(formatExamDatePtBr(null)).toBe('');
      expect(formatExamDatePtBr(undefined)).toBe('');
    });
  });

  describe('IN-01: Prevent student cancellation/reschedule when status is presente', () => {
    it('should forbid cancelStudentBooking when booking status is presente', async () => {
      db.limit.mockResolvedValueOnce([
        {
          id: 'booking-presente-1',
          matricula: '2026001',
          status: 'presente',
        },
      ]);

      await expect(
        service.cancelStudentBooking('booking-presente-1', '2026001'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should forbid rescheduleStudentBooking when booking status is presente', async () => {
      (db as any).for = jest.fn().mockResolvedValueOnce([
        {
          id: 'booking-presente-2',
          matricula: '2026001',
          status: 'presente',
          opcaoId: 'opt-1',
        },
      ]);

      await expect(
        service.rescheduleStudentBooking(
          'booking-presente-2',
          '2026001',
          'opt-2',
          '2026-2',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listBookings global status counters', () => {
    it('should return total counts for presente, ausente and cancelado across all filtered records', async () => {
      db.limit.mockReturnValueOnce(db);
      db.offset = jest.fn().mockResolvedValueOnce([
        {
          id: 'b-1',
          matricula: '2026001',
          descricao: 'Prova',
          status: 'ativo',
          periodo: '2026-2',
          data: '2026-12-10',
          createdAt: new Date('2026-12-01T10:00:00Z'),
          hora: '09:00',
          localId: 'loc-1',
          localNome: 'Polo Central',
        },
      ]);
      // Segunda consulta paralela (count + contadores por status)
      db.where
        .mockReturnValueOnce(db)
        .mockResolvedValueOnce([
          { count: 120, presente: 45, ausente: 12, cancelado: 8 },
        ]);
      jest
        .spyOn(service as any, 'enrichBookingsWithStudentInfo')
        .mockResolvedValueOnce([
          { id: 'b-1', matricula: '2026001', status: 'ativo' },
        ]);

      const result = await service.listBookings({
        periodo: '2026-2',
        page: 1,
        size: 15,
      });

      expect(result.total_records).toBe(120);
      expect(result.counts).toEqual({
        presente: 45,
        ausente: 12,
        cancelado: 8,
      });
    });
  });

  describe('createBooking unique constraint (23505) handling', () => {
    it('should convert PostgreSQL 23505 unique constraint error into BadRequestException instead of 500', async () => {
      jest.spyOn(service, 'getStudentProfile').mockResolvedValueOnce({
        matricula: 'D2610307',
        nome: 'Francisco Ferreira Rosa Neto',
        totalDisciplinas: 1,
        disciplinas: ['DESENVOLVIMENTO SOCIAL E SUSTENTABILIDADE'],
      } as any);

      // 1) existing check -> [], 2) opcao base -> valid slot, 3) locked slots -> valid slot
      db.limit.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          id: 'opt-1',
          localId: 'loc-1',
          data: new Date('2099-12-08T00:00:00.000Z'),
          hora: '13:00',
          vagas: 5,
          status: true,
        },
      ]);
      db.for = jest.fn().mockResolvedValueOnce([
        {
          id: 'opt-1',
          localId: 'loc-1',
          data: new Date('2099-12-08T00:00:00.000Z'),
          hora: '13:00',
          vagas: 5,
          status: true,
        },
      ]);
      db.returning = jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('duplicate key value'), { code: '23505' }),
        );

      await expect(
        service.createBooking({
          opcaoId: 'opt-1',
          matricula: 'D2610307',
          periodo: '2026-2',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('concludeBooking & markAbsentBooking future date/time guard', () => {
    it('should forbid concludeBooking for a future date', async () => {
      db.limit.mockResolvedValueOnce([
        {
          id: 'b-future-date',
          status: 'ativo',
          data: new Date('2099-12-08T00:00:00.000Z'),
          opcaoData: new Date('2099-12-08T00:00:00.000Z'),
          hora: '16:00',
        },
      ]);

      await expect(service.concludeBooking('b-future-date')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should forbid concludeBooking and markAbsentBooking on today when scheduled hora is in the future', async () => {
      const spNow = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      db.limit
        .mockResolvedValueOnce([
          {
            id: 'b-today-future-hr',
            status: 'ativo',
            data: new Date(`${spNow}T00:00:00.000Z`),
            opcaoData: new Date(`${spNow}T00:00:00.000Z`),
            hora: '23:59',
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'b-today-future-hr-2',
            status: 'ativo',
            data: new Date(`${spNow}T00:00:00.000Z`),
            opcaoData: new Date(`${spNow}T00:00:00.000Z`),
            hora: '23:59',
          },
        ]);

      await expect(
        service.concludeBooking('b-today-future-hr'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.markAbsentBooking('b-today-future-hr-2'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow concludeBooking when date is in the past', async () => {
      db.limit.mockResolvedValueOnce([
        {
          id: 'b-past',
          status: 'ativo',
          data: new Date('2020-01-10T00:00:00.000Z'),
          opcaoData: new Date('2020-01-10T00:00:00.000Z'),
          hora: '10:00',
        },
      ]);
      db.returning = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'b-past', status: 'presente' }]);

      const res = await service.concludeBooking('b-past');
      expect(res).toMatchObject({ id: 'b-past', status: 'presente' });
    });
  });
});
