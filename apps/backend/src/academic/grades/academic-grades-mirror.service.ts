import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { and, asc, eq, ilike, inArray, notInArray, or, sql } from 'drizzle-orm';
import { DB_CONNECTION } from '../../db/db.provider';
import {
  academicDiscente,
  academicMatricula,
  academicOnlineMatriculas,
  academicOnlineTurmas,
  academicTurma,
  avaGradesReport,
} from '../../db/schema';
import {
  getDefaultPeriod,
  getLyceumActivePeriods,
} from '../../config/app-config';
import { SyncMirrorSummary } from './interfaces/academic-grades.types';
import {
  getPeriodVariants,
  isStrictOnlineModelagem,
  matchesGradesUnit,
  normalizeGradesUnitKey,
  resolveEnrolmentStatus,
  resolveSourceInstitution,
} from './utils/enrolment-resolver';

@Injectable()
export class AcademicGradesMirrorService implements OnModuleInit {
  private readonly logger = new Logger(AcademicGradesMirrorService.name);
  private hasEnsuredSchema = false;

  constructor(
    @Inject(DB_CONNECTION) private readonly db: PostgresJsDatabase<any>,
  ) {}

  async onModuleInit() {
    await this.ensureAcademicGradesSchema();
  }

  /**
   * Garante de forma idempotente que as tabelas, colunas e índices do módulo
   * de Integração de Notas existam no banco (mesmo sem drizzle-kit push em produção).
   */
  async ensureAcademicGradesSchema() {
    if (this.hasEnsuredSchema || typeof this.db?.execute !== 'function') {
      return;
    }

    try {
      await this.db.execute(sql`
        CREATE TABLE IF NOT EXISTS "academic_online_turma" (
          "id" text PRIMARY KEY NOT NULL,
          "turma" text NOT NULL,
          "cod_turma" text,
          "disciplina" text NOT NULL,
          "nome_disciplina" text NOT NULL,
          "cod_disciplina" text,
          "curso" text,
          "curso_nome" text,
          "curso_instituicao" text,
          "periodo" text NOT NULL,
          "modelagem" text DEFAULT 'DISCIPLINA 100% ONLINE' NOT NULL,
          "sourceInstitution" text DEFAULT 'ead' NOT NULL,
          "moodle_course_id" text,
          "moodle_course_fullname" text,
          "total_alunos" integer DEFAULT 0 NOT NULL,
          "total_matriculados" integer DEFAULT 0 NOT NULL,
          "total_suspensos" integer DEFAULT 0 NOT NULL,
          "total_cancelados" integer DEFAULT 0 NOT NULL,
          "synced_at" timestamp DEFAULT now() NOT NULL,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );

        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "cod_turma" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "cod_disciplina" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "curso" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "curso_nome" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "curso_instituicao" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "modelagem" text DEFAULT 'DISCIPLINA 100% ONLINE' NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "sourceInstitution" text DEFAULT 'ead' NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "moodle_course_id" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "moodle_course_fullname" text;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "total_alunos" integer DEFAULT 0 NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "total_matriculados" integer DEFAULT 0 NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "total_suspensos" integer DEFAULT 0 NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "total_cancelados" integer DEFAULT 0 NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "synced_at" timestamp DEFAULT now() NOT NULL;
        ALTER TABLE "academic_online_turma" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp DEFAULT now() NOT NULL;

        CREATE INDEX IF NOT EXISTS "idx_ac_online_turma_periodo" ON "academic_online_turma" ("periodo");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_turma_inst" ON "academic_online_turma" ("sourceInstitution");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_turma_disc" ON "academic_online_turma" ("disciplina");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_turma_codigo" ON "academic_online_turma" ("turma");

        CREATE TABLE IF NOT EXISTS "academic_online_matricula" (
          "id" text PRIMARY KEY NOT NULL,
          "turma_id" text NOT NULL REFERENCES "academic_online_turma"("id") ON DELETE CASCADE,
          "usuario_id" text NOT NULL,
          "matricula" text NOT NULL,
          "nome_aluno" text NOT NULL,
          "email_aluno" text,
          "cpf_aluno" text,
          "periodo" text NOT NULL,
          "situacao_lyceum" text,
          "ativo_lyceum" text,
          "status_matricula" text NOT NULL,
          "enrolment_status_ava" text,
          "bloqueio_lancamento" boolean DEFAULT false NOT NULL,
          "synced_at" timestamp DEFAULT now() NOT NULL,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );

        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "email_aluno" text;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "cpf_aluno" text;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "situacao_lyceum" text;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "ativo_lyceum" text;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "enrolment_status_ava" text;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "bloqueio_lancamento" boolean DEFAULT false NOT NULL;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "synced_at" timestamp DEFAULT now() NOT NULL;
        ALTER TABLE "academic_online_matricula" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp DEFAULT now() NOT NULL;

        CREATE UNIQUE INDEX IF NOT EXISTS "unq_ac_online_mat_turma_aluno" ON "academic_online_matricula" ("turma_id", "matricula");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_mat_turma" ON "academic_online_matricula" ("turma_id");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_mat_aluno" ON "academic_online_matricula" ("matricula");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_mat_status" ON "academic_online_matricula" ("status_matricula");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_mat_periodo" ON "academic_online_matricula" ("periodo");

        CREATE TABLE IF NOT EXISTS "academic_online_nota" (
          "id" text PRIMARY KEY NOT NULL,
          "turma_id" text NOT NULL REFERENCES "academic_online_turma"("id") ON DELETE CASCADE,
          "matricula_id" text NOT NULL REFERENCES "academic_online_matricula"("id") ON DELETE CASCADE,
          "matricula" text NOT NULL,
          "sourceInstitution" text DEFAULT 'ead' NOT NULL,
          "moodle_course_id" text,
          "moodle_user_id" text,
          "va1_raw" text,
          "va2_raw" text,
          "va3_raw" text,
          "media_raw" text,
          "va1_nota" numeric(5, 2),
          "va2_nota" numeric(5, 2),
          "va3_nota" numeric(5, 2),
          "media_final_nota" numeric(5, 2),
          "va1_status" text DEFAULT 'Pendente' NOT NULL,
          "va2_status" text DEFAULT 'Pendente' NOT NULL,
          "va3_status" text DEFAULT 'Pendente' NOT NULL,
          "itens_va1" text,
          "itens_va2" text,
          "itens_va3" text,
          "raw_lista_notas" text,
          "status_consolidacao" text DEFAULT 'pendente' NOT NULL,
          "divergencia_motivo" text,
          "last_ava_sync_at" timestamp,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );

        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "sourceInstitution" text DEFAULT 'ead' NOT NULL;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "moodle_course_id" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "moodle_user_id" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va1_raw" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va2_raw" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va3_raw" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "media_raw" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va1_nota" numeric(5, 2);
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va2_nota" numeric(5, 2);
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va3_nota" numeric(5, 2);
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "media_final_nota" numeric(5, 2);
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va1_status" text DEFAULT 'Pendente' NOT NULL;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va2_status" text DEFAULT 'Pendente' NOT NULL;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "va3_status" text DEFAULT 'Pendente' NOT NULL;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "itens_va1" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "itens_va2" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "itens_va3" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "raw_lista_notas" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "status_consolidacao" text DEFAULT 'pendente' NOT NULL;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "divergencia_motivo" text;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "last_ava_sync_at" timestamp;
        ALTER TABLE "academic_online_nota" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp DEFAULT now() NOT NULL;

        CREATE UNIQUE INDEX IF NOT EXISTS "unq_ac_online_nota_turma_mat" ON "academic_online_nota" ("turma_id", "matricula");
        CREATE UNIQUE INDEX IF NOT EXISTS "unq_ac_online_nota_mat_id" ON "academic_online_nota" ("matricula_id");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_nota_turma" ON "academic_online_nota" ("turma_id");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_nota_mat" ON "academic_online_nota" ("matricula");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_nota_mat_id" ON "academic_online_nota" ("matricula_id");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_nota_status_cons" ON "academic_online_nota" ("status_consolidacao");
        CREATE INDEX IF NOT EXISTS "idx_ac_online_nota_fase_status" ON "academic_online_nota" ("va1_status", "va2_status", "va3_status");
      `);
      this.hasEnsuredSchema = true;
    } catch (err: any) {
      this.logger.warn(
        `Aviso ao garantir schema de academic_online_*: ${err?.message || err}`,
      );
    }
  }

  private buildTurmaUnitCondition(instituicao?: string) {
    const trimmed = (instituicao || '').trim();
    if (!trimmed) return undefined;

    const unitKey = normalizeGradesUnitKey(trimmed);
    if (unitKey === 'florence') {
      return or(
        ilike(academicTurma.cursoInstituicao, '%florence%'),
        ilike(academicTurma.cursoInstituicao, '%eefn%'),
      );
    }
    if (unitKey === 'uniego') {
      return or(
        ilike(academicTurma.cursoInstituicao, '%faego%'),
        ilike(academicTurma.cursoInstituicao, '%uniego%'),
      );
    }
    if (unitKey === 'raizes') {
      return or(
        ilike(academicTurma.cursoInstituicao, '%raízes%'),
        ilike(academicTurma.cursoInstituicao, '%raizes%'),
      );
    }
    if (unitKey === 'uni') {
      return ilike(academicTurma.cursoInstituicao, '%unievang%');
    }
    return ilike(academicTurma.cursoInstituicao, `%${trimmed}%`);
  }

  /**
   * Espelha as turmas 100% online do Lyceum e as matrículas discentes vinculadas,
   * classificando o status (matriculado, suspenso, cancelado) e o bloqueio de lançamento.
   */
  async syncMirror100Online(
    periodo?: string,
    onProgress?: (progress: number, step: string) => Promise<void>,
    instituicao?: string,
  ): Promise<SyncMirrorSummary> {
    await this.ensureAcademicGradesSchema();
    const targetPeriods =
      periodo && periodo.trim() ? [periodo.trim()] : getLyceumActivePeriods();
    const resolvedPeriods =
      targetPeriods.length > 0 ? targetPeriods : [getDefaultPeriod()];
    const periodLabel = resolvedPeriods[0];
    const allPeriodVariants = Array.from(
      new Set(resolvedPeriods.flatMap((p) => getPeriodVariants(p))),
    );
    const unitCondition = this.buildTurmaUnitCondition(instituicao);

    this.logger.log(
      `Iniciando espelhamento de turmas 100% online para os períodos: ${allPeriodVariants.join(', ')}${instituicao?.trim() ? ` (unidade: ${instituicao.trim()})` : ''}`,
    );
    if (onProgress) {
      await onProgress(10, 'Buscando turmas 100% online no catálogo Lyceum');
    }

    // 1. Buscar turmas candidatas no período e aplicar filtro estrito 100% online
    const rawTurmas = await this.db
      .select()
      .from(academicTurma)
      .where(
        and(
          inArray(academicTurma.periodo, allPeriodVariants),
          ...(unitCondition ? [unitCondition] : []),
          sql`(
            UPPER(TRIM(coalesce(${academicTurma.modelagem}, ''))) IN (
              'DISCIPLINA 100% ONLINE',
              'DISCIPLINA100',
              'DISCIPLINA100%ONLINE',
              '100% ONLINE',
              'DISCIPLINAS 100% ON-LINE',
              'DISCIPLINA 100% ON-LINE',
              '100% ON-LINE'
            )
            OR coalesce(${academicTurma.modelagem}, '') ~* '100\\s*%\\s*on-?line|disciplina\\s*100'
          )`,
          sql`coalesce(${academicTurma.modelagem}, '') !~* 'presencial|semipresencial|pr[aá]tica'`,
        ),
      )
      .orderBy(asc(academicTurma.turma));

    const eligibleTurmas = rawTurmas.filter(
      (t) =>
        isStrictOnlineModelagem(t.modelagem) &&
        matchesGradesUnit(
          t.cursoInstituicao,
          resolveSourceInstitution(t.cursoInstituicao),
          instituicao,
        ),
    );

    if (eligibleTurmas.length === 0) {
      this.logger.log(
        'Nenhuma turma 100% online encontrada para os períodos informados.',
      );
      if (onProgress) {
        await onProgress(100, 'Nenhuma turma 100% online encontrada');
      }
      return {
        periodo: periodLabel,
        turmasEspelhadas: 0,
        matriculasSincronizadas: 0,
        totalMatriculados: 0,
        totalSuspensos: 0,
        totalCancelados: 0,
      };
    }

    const now = new Date();

    // 2. Upsert em lote das turmas 100% online espelhadas
    if (onProgress) {
      await onProgress(
        30,
        `Espelhando ${eligibleTurmas.length} turmas 100% online`,
      );
    }

    const turmaUpsertPayloads = eligibleTurmas.map((t) => ({
      id: t.id,
      turma: (t.turma || t.codTurma || t.id).trim(),
      codTurma: t.id,
      disciplina: (t.disciplina || t.codDisciplina || t.id).trim(),
      nomeDisciplina: (t.nomeDisciplina || t.disciplina || 'Disciplina').trim(),
      codDisciplina: t.codDisciplina || t.disciplina || null,
      curso: t.curso || null,
      cursoNome: t.cursoNome || null,
      cursoInstituicao: t.cursoInstituicao || null,
      periodo: (t.periodo || periodLabel).trim(),
      modelagem: (t.modelagem || 'DISCIPLINA 100% ONLINE').trim(),
      sourceInstitution: resolveSourceInstitution(t.cursoInstituicao),
      syncedAt: now,
      updatedAt: now,
    }));

    const TURMA_BATCH_SIZE = 500;
    for (let i = 0; i < turmaUpsertPayloads.length; i += TURMA_BATCH_SIZE) {
      const chunk = turmaUpsertPayloads.slice(i, i + TURMA_BATCH_SIZE);
      await this.db
        .insert(academicOnlineTurmas)
        .values(chunk)
        .onConflictDoUpdate({
          target: academicOnlineTurmas.id,
          set: {
            turma: sql`EXCLUDED.turma`,
            codTurma: sql`EXCLUDED.cod_turma`,
            disciplina: sql`EXCLUDED.disciplina`,
            nomeDisciplina: sql`EXCLUDED.nome_disciplina`,
            codDisciplina: sql`EXCLUDED.cod_disciplina`,
            curso: sql`EXCLUDED.curso`,
            cursoNome: sql`EXCLUDED.curso_nome`,
            cursoInstituicao: sql`EXCLUDED.curso_instituicao`,
            periodo: sql`EXCLUDED.periodo`,
            modelagem: sql`EXCLUDED.modelagem`,
            sourceInstitution: sql`EXCLUDED."sourceInstitution"`,
            syncedAt: sql`EXCLUDED.synced_at`,
            updatedAt: sql`EXCLUDED."updatedAt"`,
          },
        });
    }

    // 3. Buscar matrículas discentes vinculadas (nivel = '2') e dados dos discentes
    if (onProgress) {
      await onProgress(55, 'Carregando matrículas e status dos discentes');
    }

    const turmaIds = turmaUpsertPayloads.map((t) => t.id);
    const turmaInfoMap = new Map(turmaUpsertPayloads.map((t) => [t.id, t]));

    const rawEnrollments = await this.db
      .select({
        turmaId: academicMatricula.turmaId,
        usuarioId: academicMatricula.usuarioId,
        situacaoLyceum: academicMatricula.situacao,
        ativoLyceum: academicMatricula.ativo,
        matricula: academicDiscente.matricula,
        nome: academicDiscente.nome,
        sobrenome: academicDiscente.sobrenome,
        nomeSocial: academicDiscente.nomeSocial,
        email: academicDiscente.email,
        cpf: academicDiscente.cpf,
      })
      .from(academicMatricula)
      .innerJoin(
        academicDiscente,
        eq(academicMatricula.usuarioId, academicDiscente.id),
      )
      .where(
        and(
          inArray(academicMatricula.turmaId, turmaIds),
          eq(academicMatricula.nivel, '2'),
        ),
      )
      .orderBy(asc(academicMatricula.turmaId), asc(academicDiscente.matricula));

    // 4. Buscar eventual status no AVA para enriquecimento cruzado / fallback
    const uniqueMatriculas = Array.from(
      new Set(
        rawEnrollments.map((e) => (e.matricula || '').trim()).filter(Boolean),
      ),
    );

    const avaCoursesByMat = new Map<
      string,
      Array<{ courseLower: string; status: string }>
    >();
    const avaStatusByMat = new Map<string, string>();

    if (uniqueMatriculas.length > 0) {
      const MAT_QUERY_CHUNK = 1000;
      for (let i = 0; i < uniqueMatriculas.length; i += MAT_QUERY_CHUNK) {
        const matChunk = uniqueMatriculas.slice(i, i + MAT_QUERY_CHUNK);
        const avaRows = await this.db
          .select({
            userIdentification: avaGradesReport.userIdentification,
            courseFullname: avaGradesReport.courseFullname,
            courseShortname: avaGradesReport.courseShortname,
            enrolmentStatus: avaGradesReport.enrolmentStatus,
          })
          .from(avaGradesReport)
          .where(
            and(
              inArray(avaGradesReport.userIdentification, matChunk),
              inArray(avaGradesReport.periodo, allPeriodVariants),
            ),
          );

        for (const r of avaRows) {
          const mat = (r.userIdentification || '').trim();
          const st = (r.enrolmentStatus || '').trim();
          if (!mat || !st) continue;
          if (!avaStatusByMat.has(mat)) {
            avaStatusByMat.set(mat, st);
          }
          const courseLower = (r.courseFullname || '').trim().toLowerCase();
          if (courseLower) {
            const list = avaCoursesByMat.get(mat) || [];
            list.push({ courseLower, status: st });
            avaCoursesByMat.set(mat, list);
          }
        }
      }
    }

    // 5. Montar registros normalizados e deduplicados por (turmaId, matricula)
    const dedupEnrollments = new Map<string, any>();
    for (const row of rawEnrollments) {
      const turmaMeta = turmaInfoMap.get(row.turmaId);
      const matriculaCode = (row.matricula || row.usuarioId || '').trim();
      if (!turmaMeta || !matriculaCode) continue;

      const fullName = (
        row.nomeSocial ||
        `${row.nome || ''} ${row.sobrenome || ''}`.trim() ||
        matriculaCode
      ).trim();

      let enrolmentStatusAva: string | null = null;
      const turmaIdToken = turmaMeta.id.toLowerCase();
      const turmaToken = turmaMeta.turma.toLowerCase();
      const matCourses = avaCoursesByMat.get(matriculaCode) || [];
      for (const entry of matCourses) {
        if (entry.courseLower.includes(turmaIdToken)) {
          enrolmentStatusAva = entry.status;
          break;
        }
      }
      if (!enrolmentStatusAva) {
        for (const entry of matCourses) {
          if (entry.courseLower.includes(turmaToken)) {
            enrolmentStatusAva = entry.status;
            break;
          }
        }
      }
      if (!enrolmentStatusAva) {
        enrolmentStatusAva = avaStatusByMat.get(matriculaCode) || null;
      }

      const resolved = resolveEnrolmentStatus(
        row.situacaoLyceum,
        row.ativoLyceum,
        enrolmentStatusAva,
      );

      dedupEnrollments.set(`${row.turmaId}::${matriculaCode}`, {
        turmaId: row.turmaId,
        usuarioId: row.usuarioId,
        matricula: matriculaCode,
        nomeAluno: fullName,
        emailAluno: row.email || null,
        cpfAluno: row.cpf || null,
        periodo: turmaMeta.periodo,
        situacaoLyceum: row.situacaoLyceum || null,
        ativoLyceum: row.ativoLyceum || null,
        statusMatricula: resolved.statusMatricula,
        enrolmentStatusAva,
        bloqueioLancamento: resolved.bloqueioLancamento,
        syncedAt: now,
        updatedAt: now,
      });
    }

    const matriculaPayloads = Array.from(dedupEnrollments.values()).sort(
      (a, b) =>
        a.turmaId.localeCompare(b.turmaId) ||
        a.matricula.localeCompare(b.matricula),
    );

    if (onProgress) {
      await onProgress(
        75,
        `Gravando ${matriculaPayloads.length} matrículas espelhadas`,
      );
    }

    // Calcular contadores por turma e totais globais
    const countsByTurma = new Map<
      string,
      { total: number; mat: number; susp: number; canc: number }
    >();
    let totalMatriculados = 0;
    let totalSuspensos = 0;
    let totalCancelados = 0;

    for (const tId of turmaIds) {
      countsByTurma.set(tId, { total: 0, mat: 0, susp: 0, canc: 0 });
    }
    for (const item of matriculaPayloads) {
      const c = countsByTurma.get(item.turmaId) || {
        total: 0,
        mat: 0,
        susp: 0,
        canc: 0,
      };
      c.total++;
      if (item.statusMatricula === 'matriculado') {
        c.mat++;
        totalMatriculados++;
      } else if (item.statusMatricula === 'suspenso') {
        c.susp++;
        totalSuspensos++;
      } else if (item.statusMatricula === 'cancelado') {
        c.canc++;
        totalCancelados++;
      }
      countsByTurma.set(item.turmaId, c);
    }

    // 6. Persistir matrículas, remover órfãs e atualizar totalizadores em transação atômica
    const activeMatriculasByTurma = new Map<string, string[]>();
    for (const item of matriculaPayloads) {
      const list = activeMatriculasByTurma.get(item.turmaId) || [];
      list.push(item.matricula);
      activeMatriculasByTurma.set(item.turmaId, list);
    }

    await this.db.transaction(async (tx) => {
      const MAT_BATCH_SIZE = 500;
      for (let i = 0; i < matriculaPayloads.length; i += MAT_BATCH_SIZE) {
        const chunk = matriculaPayloads.slice(i, i + MAT_BATCH_SIZE);
        await tx
          .insert(academicOnlineMatriculas)
          .values(chunk)
          .onConflictDoUpdate({
            target: [
              academicOnlineMatriculas.turmaId,
              academicOnlineMatriculas.matricula,
            ],
            set: {
              usuarioId: sql`EXCLUDED.usuario_id`,
              nomeAluno: sql`EXCLUDED.nome_aluno`,
              emailAluno: sql`EXCLUDED.email_aluno`,
              cpfAluno: sql`EXCLUDED.cpf_aluno`,
              periodo: sql`EXCLUDED.periodo`,
              situacaoLyceum: sql`EXCLUDED.situacao_lyceum`,
              ativoLyceum: sql`EXCLUDED.ativo_lyceum`,
              statusMatricula: sql`EXCLUDED.status_matricula`,
              enrolmentStatusAva: sql`EXCLUDED.enrolment_status_ava`,
              bloqueioLancamento: sql`EXCLUDED.bloqueio_lancamento`,
              syncedAt: sql`EXCLUDED.synced_at`,
              updatedAt: sql`EXCLUDED."updatedAt"`,
            },
          });
      }

      for (const turmaId of turmaIds) {
        const activeList = activeMatriculasByTurma.get(turmaId) || [];
        if (activeList.length > 0) {
          await tx
            .delete(academicOnlineMatriculas)
            .where(
              and(
                eq(academicOnlineMatriculas.turmaId, turmaId),
                notInArray(academicOnlineMatriculas.matricula, activeList),
              ),
            );
        } else {
          await tx
            .delete(academicOnlineMatriculas)
            .where(eq(academicOnlineMatriculas.turmaId, turmaId));
        }
      }

      for (const [turmaId, counts] of countsByTurma.entries()) {
        await tx
          .update(academicOnlineTurmas)
          .set({
            totalAlunos: counts.total,
            totalMatriculados: counts.mat,
            totalSuspensos: counts.susp,
            totalCancelados: counts.canc,
            updatedAt: now,
          })
          .where(eq(academicOnlineTurmas.id, turmaId));
      }
    });

    if (onProgress) {
      await onProgress(
        100,
        `Espelhamento concluído: ${turmaUpsertPayloads.length} turmas e ${matriculaPayloads.length} matrículas`,
      );
    }

    this.logger.log(
      `Espelhamento finalizado: ${turmaUpsertPayloads.length} turmas, ${matriculaPayloads.length} matrículas (${totalMatriculados} matriculados, ${totalSuspensos} suspensos, ${totalCancelados} cancelados).`,
    );

    return {
      periodo: periodLabel,
      turmasEspelhadas: turmaUpsertPayloads.length,
      matriculasSincronizadas: matriculaPayloads.length,
      totalMatriculados,
      totalSuspensos,
      totalCancelados,
    };
  }
}
