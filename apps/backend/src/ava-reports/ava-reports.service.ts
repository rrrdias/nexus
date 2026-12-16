import {
  Injectable,
  Inject,
  Optional,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DB_CONNECTION } from '../db/db.provider';

import {
  eq,
  ne,
  ilike,
  and,
  inArray,
  or,
  isNull,
  isNotNull,
  not,
  sql,
  desc,
} from 'drizzle-orm';

import {
  avaProgressReport,
  avaGradesReport,
  avaConsolidatedReport,
  systemModules,
  usersSystemAccess,
  userGroups,
  groupSystemAccess,
} from '../db/schema';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { AvaSyncService } from '../ava-sync/ava-sync.service';
import { getAvaMoodleSyncTasks } from '../ava-sync/moodle-sync-config';
import { getAcademicPhaseDates, getDefaultPeriod } from '../config/app-config';
import { CacheService } from '../cache/cache.service';

type SessionUser = {
  id?: string;
  isSuperAdmin?: boolean;
  isDisabled?: boolean;
};

/**
 * Classifica o tipo da turma no AVA EaD a partir da subcategoria do Moodle.
 */
export function resolveTipoTurmaEad(
  subcategoria?: string | null,
): 'Regular' | 'Especial' | null {
  const norm = String(subcategoria || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return null;
  if (norm.includes('especia')) return 'Especial';
  if (norm.includes('regular')) return 'Regular';
  return null;
}

/**
 * Conta a quantidade distinta de Unidades Temáticas presentes nas listas
 * de atividades/notas das fases de uma disciplina EaD.
 */
export function countUnidadesTematicas(
  ...lists: Array<string | null | undefined>
): number {
  const unitNumbers = new Set<number>();
  for (const rawList of lists) {
    if (!rawList || typeof rawList !== 'string') continue;
    for (const entry of rawList.split('|')) {
      const title = entry.split(':')[0]?.trim();
      if (!title) continue;
      const match = title.match(/(?:\bunidade\s+tem[aá]tica|\but)\s*0*(\d+)/i);
      if (match && match[1]) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > 0) {
          unitNumbers.add(num);
        }
      }
    }
  }
  return unitNumbers.size;
}

export type VaPendencyKey = 'va1' | 'va2_obj' | 'va2_sub' | 'va3';

const VALID_VA_PENDENCIES = new Set<VaPendencyKey>([
  'va1',
  'va2_obj',
  'va2_sub',
  'va3',
]);

/**
 * Faz o parse e valida filtros de pendência de VA recebidos como string CSV ou array.
 */
export function parseVaPendencyFilters(raw: unknown): VaPendencyKey[] {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];

  const result: VaPendencyKey[] = [];
  const seen = new Set<VaPendencyKey>();

  for (const item of items) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase() as VaPendencyKey;
    if (VALID_VA_PENDENCIES.has(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }

  return result;
}

function buildVaPendencyCondition(
  notasCol: any,
  progressoCol: any,
  nameRegex: string,
) {
  const existsPattern = `(^|\\|)[^|]*${nameRegex}[^|]*`;
  const gradedPattern = `(^|\\|)[^|]*${nameRegex}[^|:]*:[0-9]+(\\.[0-9]+)?:`;
  const completedPattern = `(^|\\|)[^|]*${nameRegex}[^|:]*:conclu[ií]do:`;

  return sql`(
    (coalesce(${notasCol}, '') ~* ${existsPattern} OR coalesce(${progressoCol}, '') ~* ${existsPattern})
    AND NOT (coalesce(${notasCol}, '') ~* ${gradedPattern})
    AND NOT (coalesce(${progressoCol}, '') ~* ${completedPattern})
  )`;
}

@Injectable()
export class AvaReportsService {
  private readonly termosSemAcesso = [
    'nunca acessou',
    'sem acesso',
    '',
    'none',
    'nulo',
    '-',
  ];

  constructor(
    @Inject(DB_CONNECTION) private readonly db: PostgresJsDatabase<any>,
    private readonly avaSyncService: AvaSyncService,
    @Optional() private readonly cacheService?: CacheService,
  ) {}

  private static avaAccessCache = new Map<
    string,
    { hasAccess: boolean; timestamp: number }
  >();
  private static readonly ACCESS_CACHE_TTL_MS = 60_000;

  async assertAvaAccess(user?: SessionUser) {
    if (!user?.id || user.isDisabled) {
      throw new UnauthorizedException('Acesso negado.');
    }

    if (user.isSuperAdmin) return;

    const now = Date.now();
    const cached = AvaReportsService.avaAccessCache.get(user.id);
    if (
      cached &&
      now - cached.timestamp < AvaReportsService.ACCESS_CACHE_TTL_MS
    ) {
      if (!cached.hasAccess)
        throw new ForbiddenException('Acesso negado ao módulo AVA.');
      return;
    }

    const directAccess = await this.db
      .select({ id: systemModules.id })
      .from(usersSystemAccess)
      .innerJoin(
        systemModules,
        eq(usersSystemAccess.systemModuleId, systemModules.id),
      )
      .where(
        and(
          eq(usersSystemAccess.userId, user.id),
          eq(systemModules.slug, 'ava'),
          eq(systemModules.isActive, true),
        ),
      )
      .limit(1);

    if (directAccess.length > 0) {
      AvaReportsService.avaAccessCache.set(user.id, {
        hasAccess: true,
        timestamp: now,
      });
      return;
    }

    const groupAccess = await this.db
      .select({ id: systemModules.id })
      .from(userGroups)
      .innerJoin(
        groupSystemAccess,
        eq(userGroups.groupId, groupSystemAccess.groupId),
      )
      .innerJoin(
        systemModules,
        eq(groupSystemAccess.systemModuleId, systemModules.id),
      )
      .where(
        and(
          eq(userGroups.userId, user.id),
          eq(systemModules.slug, 'ava'),
          eq(systemModules.isActive, true),
        ),
      )
      .limit(1);

    if (groupAccess.length === 0) {
      AvaReportsService.avaAccessCache.set(user.id, {
        hasAccess: false,
        timestamp: now,
      });
      throw new ForbiddenException('Acesso negado ao módulo AVA.');
    }

    AvaReportsService.avaAccessCache.set(user.id, {
      hasAccess: true,
      timestamp: now,
    });
  }

  private parseProgress(value: any) {
    if (value === null || value === undefined || value === '' || value === '-')
      return null;
    const parsed = parseFloat(String(value).replace('%', '').replace(',', '.'));
    return isNaN(parsed) ? null : parsed;
  }

  private calculateFaseStatus(
    mediaFase: number,
    dataInicio: Date,
    dataFim: Date,
  ) {
    const hoje = new Date();
    if (hoje < dataInicio) return 'neutral';
    if (mediaFase >= 100) return 'success';
    if (hoje > dataFim) return 'danger';
    if (mediaFase < 40) return 'danger';
    return 'warning';
  }

  private isSemAcesso(value: unknown) {
    return this.termosSemAcesso.includes(
      String(value || '')
        .trim()
        .toLowerCase(),
    );
  }

  private calculateDiasSemAcesso(lastaccess: unknown) {
    const acessoStr = String(lastaccess || '').trim();
    if (!acessoStr || this.isSemAcesso(acessoStr)) return '-';

    const parts = acessoStr.split('/');
    if (parts.length !== 3) return '-';

    const d = parseInt(parts[0]);
    const m = parseInt(parts[1]) - 1;
    const y = parseInt(parts[2]);
    if (isNaN(d) || isNaN(m) || isNaN(y)) return '-';

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const dt = new Date(y, m, d);
    const diff = Math.floor(
      (hoje.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24),
    );
    return String(diff >= 0 ? diff : 0);
  }

  private buildEnrolmentStatusCondition(column: any, statusFilter: string) {
    const norm = statusFilter.trim().toLowerCase();
    if (norm === 'ativo') {
      return or(ilike(column, '%ativ%'), ilike(column, '%matriculad%'));
    }
    if (norm === 'suspenso') {
      return or(
        ilike(column, '%suspens%'),
        ilike(column, '%trancad%'),
        ilike(column, '%inativ%'),
      );
    }
    if (norm === 'cancelado') {
      return or(
        ilike(column, '%cancelad%'),
        ilike(column, '%desvinculad%'),
        ilike(column, '%desistent%'),
        ilike(column, '%evadid%'),
        ilike(column, '%transferid%'),
      );
    }
    return ilike(column, `%${statusFilter}%`);
  }

  private buildProgressConditions(filters: any) {
    const conditions: any[] = [];

    if (filters.sourceInstitution)
      conditions.push(
        eq(avaProgressReport.sourceInstitution, filters.sourceInstitution),
      );
    if (filters.aluno)
      conditions.push(ilike(avaProgressReport.aluno, `%${filters.aluno}%`));
    if (filters.curso)
      conditions.push(ilike(avaProgressReport.curso, `%${filters.curso}%`));
    if (filters.usuario)
      conditions.push(ilike(avaProgressReport.usuario, `%${filters.usuario}%`));
    if (filters.matricula)
      conditions.push(
        ilike(avaProgressReport.matricula, `%${filters.matricula}%`),
      );

    const periodoFilter =
      filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
    if (periodoFilter)
      conditions.push(ilike(avaProgressReport.periodo, `%${periodoFilter}%`));

    if (filters.curso_perfil)
      conditions.push(
        ilike(avaProgressReport.cursoPerfil, `%${filters.curso_perfil}%`),
      );
    if (filters.periodo_perfil)
      conditions.push(
        ilike(avaProgressReport.periodoPerfil, `%${filters.periodo_perfil}%`),
      );
    if (filters.unidade_fisica)
      conditions.push(
        ilike(avaProgressReport.unidadeFisica, `%${filters.unidade_fisica}%`),
      );
    if (filters.enrolment_status)
      conditions.push(
        this.buildEnrolmentStatusCondition(
          avaProgressReport.enrolmentStatus,
          filters.enrolment_status,
        ),
      );

    const acesso_value = filters.lastaccess;
    const filtro_inatividade = filters.dias_sem_acesso;

    if (acesso_value === 'sem_acesso') {
      conditions.push(
        or(
          isNull(avaProgressReport.lastaccess),
          inArray(
            sql`lower(trim(coalesce(${avaProgressReport.lastaccess}, '')))`,
            this.termosSemAcesso,
          ),
        ),
      );
    } else if (acesso_value === 'com_acesso') {
      conditions.push(
        and(
          isNotNull(avaProgressReport.lastaccess),
          not(
            inArray(
              sql`lower(trim(coalesce(${avaProgressReport.lastaccess}, '')))`,
              this.termosSemAcesso,
            ),
          ),
        ),
      );
    } else if (acesso_value) {
      conditions.push(ilike(avaProgressReport.lastaccess, `%${acesso_value}%`));
    }

    if (filtro_inatividade) {
      if (filtro_inatividade.includes('-')) {
        const [minD, maxD] = filtro_inatividade.split('-').map(Number);
        if (!isNaN(minD) && !isNaN(maxD)) {
          conditions.push(
            sql`(${avaProgressReport.diasSemAcesso} ~ '^[0-9]+$' and ${avaProgressReport.diasSemAcesso}::integer between ${minD} and ${maxD})`,
          );
        }
      } else {
        const match = filtro_inatividade.match(/\d+/);
        if (match) {
          const valMin = parseInt(match[0]);
          conditions.push(
            sql`(${avaProgressReport.diasSemAcesso} ~ '^[0-9]+$' and ${avaProgressReport.diasSemAcesso}::integer >= ${valMin})`,
          );
        }
      }
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
  }

  private buildGradesConditions(filters: any) {
    const conditions: any[] = [];

    if (filters.sourceInstitution)
      conditions.push(
        eq(avaGradesReport.sourceInstitution, filters.sourceInstitution),
      );
    if (filters.aluno)
      conditions.push(ilike(avaGradesReport.studentName, `%${filters.aluno}%`));
    if (filters.curso)
      conditions.push(
        ilike(avaGradesReport.courseFullname, `%${filters.curso}%`),
      );
    if (filters.usuario)
      conditions.push(
        ilike(avaGradesReport.userUsername, `%${filters.usuario}%`),
      );
    if (filters.matricula)
      conditions.push(
        ilike(avaGradesReport.userIdentification, `%${filters.matricula}%`),
      );

    const periodoFilter =
      filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
    if (periodoFilter)
      conditions.push(ilike(avaGradesReport.periodo, `%${periodoFilter}%`));

    if (filters.curso_perfil)
      conditions.push(
        ilike(avaGradesReport.cursoPerfil, `%${filters.curso_perfil}%`),
      );
    if (filters.periodo_perfil)
      conditions.push(
        ilike(avaGradesReport.periodoPerfil, `%${filters.periodo_perfil}%`),
      );
    if (filters.unidade_fisica)
      conditions.push(
        ilike(avaGradesReport.unidadeFisica, `%${filters.unidade_fisica}%`),
      );
    if (filters.enrolment_status)
      conditions.push(
        this.buildEnrolmentStatusCondition(
          avaGradesReport.enrolmentStatus,
          filters.enrolment_status,
        ),
      );

    const acesso_value = filters.lastaccess;
    const filtro_inatividade = filters.dias_sem_acesso;

    if (acesso_value === 'sem_acesso') {
      conditions.push(
        or(
          isNull(avaGradesReport.lastaccess),
          inArray(
            sql`lower(trim(coalesce(${avaGradesReport.lastaccess}, '')))`,
            this.termosSemAcesso,
          ),
        ),
      );
    } else if (acesso_value === 'com_acesso') {
      conditions.push(
        and(
          isNotNull(avaGradesReport.lastaccess),
          not(
            inArray(
              sql`lower(trim(coalesce(${avaGradesReport.lastaccess}, '')))`,
              this.termosSemAcesso,
            ),
          ),
        ),
      );
    } else if (acesso_value) {
      conditions.push(ilike(avaGradesReport.lastaccess, `%${acesso_value}%`));
    }

    if (filtro_inatividade) {
      if (filtro_inatividade.includes('-')) {
        const [minD, maxD] = filtro_inatividade.split('-').map(Number);
        if (!isNaN(minD) && !isNaN(maxD)) {
          conditions.push(
            sql`(${avaGradesReport.lastaccess} is not null and lower(trim(${avaGradesReport.lastaccess})) not in ('nunca acessou', 'sem acesso', '', 'none', 'nulo', '-'))`,
          );
        }
      }
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
  }

  async getProgressData(
    user: SessionUser,
    page: number,
    size: number,
    filters: any,
  ) {
    await this.assertAvaAccess(user);

    try {
      const whereClause = this.buildProgressConditions(filters);

      // 1. Contagem total diretamente no PostgreSQL
      const [countRes] = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(avaProgressReport)
        .where(whereClause);

      const total_records = Number(countRes?.count || 0);
      const total_pages = Math.ceil(total_records / size) || 1;
      const offset = (page - 1) * size;

      // 2. Busca paginada SQL com LIMIT e OFFSET (sem carregar base inteira na RAM)
      const pageRows =
        total_records > 0
          ? await this.db
              .select()
              .from(avaProgressReport)
              .where(whereClause)
              .orderBy(
                avaProgressReport.aluno,
                avaProgressReport.curso,
                avaProgressReport.id,
              )
              .limit(size)
              .offset(offset)
          : [];

      const data = pageRows.map((row) => ({
        ...row,
        diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
      }));

      // 3. Agregações estatísticas em SQL nativo no PostgreSQL
      const [statsRes] = await this.db
        .select({
          avgTotal: sql<number>`avg(nullif(regexp_replace(${avaProgressReport.progressoTotal}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF1: sql<number>`avg(nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF2: sql<number>`avg(nullif(regexp_replace(${avaProgressReport.fase2}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF3: sql<number>`avg(nullif(regexp_replace(${avaProgressReport.fase3}, '[^0-9.]', '', 'g'), '')::numeric)`,
          matSemAcesso: sql<number>`count(case when lower(trim(coalesce(${avaProgressReport.lastaccess}, ''))) in ('nunca acessou', 'sem acesso', '', 'none', 'nulo', '-') then 1 end)`,
          uniqueStudents: sql<number>`count(distinct coalesce(nullif(${avaProgressReport.alunoId}, ''), ${avaProgressReport.matricula}))`,
          uniqueDisciplines: sql<number>`count(distinct ${avaProgressReport.curso})`,
          belowExpected: sql<number>`count(case when (
          (nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), '')::numeric < 40) or
          (nullif(regexp_replace(${avaProgressReport.fase2}, '[^0-9.]', '', 'g'), '')::numeric < 40) or
          (nullif(regexp_replace(${avaProgressReport.fase3}, '[^0-9.]', '', 'g'), '')::numeric < 40)
        ) then 1 end)`,
        })
        .from(avaProgressReport)
        .where(whereClause);

      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);

      const phaseDates = getAcademicPhaseDates();
      const inicio_f1 = phaseDates.fase1.inicio;
      const fim_f1 = phaseDates.fase1.fim;
      const inicio_f2 = phaseDates.fase2.inicio;
      const fim_f2 = phaseDates.fase2.fim;
      const inicio_f3 = phaseDates.fase3.inicio;
      const fim_f3 = phaseDates.fase3.fim;

      const avg_total = statsRes?.avgTotal
        ? Math.round(Number(statsRes.avgTotal))
        : 0;
      const avg_f1 = statsRes?.avgF1 ? Math.round(Number(statsRes.avgF1)) : 0;
      const avg_f2 = statsRes?.avgF2 ? Math.round(Number(statsRes.avgF2)) : 0;
      const avg_f3 = statsRes?.avgF3 ? Math.round(Number(statsRes.avgF3)) : 0;

      const status_f1 = this.calculateFaseStatus(avg_f1, inicio_f1, fim_f1);
      const status_f2 =
        hoje >= inicio_f2
          ? this.calculateFaseStatus(avg_f2, inicio_f2, fim_f2)
          : 'neutral';
      const status_f3 =
        hoje >= inicio_f3
          ? this.calculateFaseStatus(avg_f3, inicio_f3, fim_f3)
          : 'neutral';

      const below_expected_count = Number(statsRes?.belowExpected || 0);
      const average_below_expected =
        total_records > 0
          ? Math.round((below_expected_count / total_records) * 100)
          : 0;

      const count_mat_sem_acesso = Number(statsRes?.matSemAcesso || 0);
      const percent_mat_sem_acesso =
        total_records > 0
          ? Math.round((count_mat_sem_acesso / total_records) * 100)
          : 0;

      const total_alunos_unicos = Number(statsRes?.uniqueStudents || 0);
      const total_disciplinas = Number(statsRes?.uniqueDisciplines || 0);

      return {
        page,
        size,
        total_records,
        total_pages,
        data,
        average_progress: avg_total,
        below_expected: below_expected_count,
        average_below_expected,
        total_disciplines: total_disciplinas,
        critical_disciplines: 0,
        average_fase1: avg_f1,
        status_fase1: status_f1,
        f1_below: 0,
        f1_crit: 0,
        average_fase2: avg_f2,
        status_fase2: status_f2,
        f2_below: 0,
        f2_crit: 0,
        average_fase3: avg_f3,
        status_fase3: status_f3,
        f3_below: 0,
        f3_crit: 0,
        count_mat_sem_acesso,
        percent_mat_sem_acesso,
        count_alunos_sem_acesso: count_mat_sem_acesso,
        percent_alunos_sem_acesso: percent_mat_sem_acesso,
        total_alunos_unicos,
        matriculas_em_dia: Math.max(0, total_records - below_expected_count),
        percent_matriculas_em_dia:
          total_records > 0
            ? Math.round(
                (Math.max(0, total_records - below_expected_count) /
                  total_records) *
                  100,
              )
            : 0,
      };
    } catch (error) {
      console.error('Erro em getProgressData:', error);
      throw new Error('Falha ao buscar dados de progresso');
    }
  }

  async getProgressExportData(user: SessionUser, filters: any) {
    await this.assertAvaAccess(user);

    try {
      const whereClause = this.buildProgressConditions(filters);
      const rawData = await this.db
        .select()
        .from(avaProgressReport)
        .where(whereClause)
        .orderBy(avaProgressReport.aluno, avaProgressReport.curso)
        .limit(20000); // Teto de segurança para evitar saturação de streaming

      return rawData.map((row) => ({
        ...row,
        diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
      }));
    } catch (error) {
      console.error('Erro ao buscar dados para exportação:', error);
      throw new Error('Falha ao exportar dados');
    }
  }

  async syncMoodleData(
    user: SessionUser,
    institution?: string,
    type?: 'grades' | 'progress',
    options?: { skipAttTrigger?: boolean },
  ) {
    await this.assertAvaAccess(user);

    try {
      const inst = institution?.toLowerCase() || 'ead';
      const allTasks = getAvaMoodleSyncTasks();

      let tasksToProcess = allTasks;
      if (institution)
        tasksToProcess = tasksToProcess.filter((t) => t.name === inst);
      if (type) tasksToProcess = tasksToProcess.filter((t) => t.type === type);

      if (tasksToProcess.length === 0) {
        throw new BadRequestException(
          'Nenhuma tarefa de sincronização correspondente encontrada.',
        );
      }

      const results: any[] = [];
      for (const task of tasksToProcess) {
        const attUrl = options?.skipAttTrigger ? undefined : task.att;
        const res =
          task.type === 'grades'
            ? await this.avaSyncService.syncGrades(task.name, task.get, attUrl)
            : await this.avaSyncService.syncProgress(
                task.name,
                task.get,
                attUrl,
              );
        results.push(res);
      }

      const onlyErrors = results.filter((r) => r.status === 'error');
      const onlySkipped = results.filter((r) => r.status === 'skipped');
      const onlyQueued = results.filter((r) => r.status === 'queued');
      const onlySuccess = results.filter((r) => r.status === 'success');

      if (onlySkipped.length === results.length && results.length > 0) {
        const reasons = results
          .map((r) => `${r.source}: ${r.reason || r.status}`)
          .join('; ');
        throw new BadRequestException(
          `Sincronização não executada: ${reasons}`,
        );
      }

      if (onlyErrors.length === results.length && results.length > 0) {
        const reasons = results
          .map((r) => `${r.source}: ${r.reason || r.status}`)
          .join('; ');
        throw new BadRequestException(`Falha na sincronização: ${reasons}`);
      }

      const hasQueued = onlyQueued.length > 0;
      let message = 'Sincronização concluída com sucesso.';
      if (hasQueued && onlySuccess.length === 0) {
        message =
          'Solicitação de geração enviada ao Moodle com sucesso. O relatório está sendo processado na fila do Moodle e estará pronto em instantes.';
      } else if (hasQueued && onlySuccess.length > 0) {
        message =
          'Dados disponíveis sincronizados com sucesso. Os relatórios pendentes foram solicitados ao Moodle e estão sendo gerados.';
      }

      return { success: true, queued: hasQueued, message, results };
    } catch (error: any) {
      console.error('Erro na action de sync:', error);
      if (
        error instanceof BadRequestException ||
        error instanceof UnauthorizedException
      ) {
        throw error;
      }
      throw new BadRequestException(
        error.message || 'Erro interno na sincronização',
      );
    }
  }

  async getGradesData(
    user: SessionUser,
    page: number,
    size: number,
    filters: any,
  ) {
    await this.assertAvaAccess(user);

    try {
      const whereClause = this.buildGradesConditions(filters);

      const parseGrade = (value: any) => {
        if (
          value === null ||
          value === undefined ||
          value === '' ||
          value === '-'
        )
          return null;
        const parsed = parseFloat(String(value).replace(',', '.'));
        return isNaN(parsed) ? null : parsed;
      };

      const normalize = (value: number | null): number | null => {
        if (value === null) return null;
        if (value <= 10) return Number((value * 10).toFixed(1));
        return Number(value.toFixed(1));
      };

      const getNormalizedGrade = (value: any) => normalize(parseGrade(value));

      // 1. Contagem total de registros no PostgreSQL
      const [countRes] = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(avaGradesReport)
        .where(whereClause);

      const total_records = Number(countRes?.count || 0);
      const total_pages = Math.ceil(total_records / size) || 1;
      const offset = (page - 1) * size;

      const joinCondition = and(
        eq(
          avaProgressReport.sourceInstitution,
          avaGradesReport.sourceInstitution,
        ),
        or(
          and(
            isNotNull(avaGradesReport.userId),
            eq(avaGradesReport.userId, avaProgressReport.alunoId),
          ),
          and(
            isNotNull(avaGradesReport.userIdentification),
            eq(avaGradesReport.userIdentification, avaProgressReport.matricula),
          ),
        ),
        eq(avaProgressReport.curso, avaGradesReport.courseFullname),
      );

      // 2. Consulta paginada no PostgreSQL
      const pageRows =
        total_records > 0
          ? await this.db
              .select({
                id: avaGradesReport.id,
                sourceInstitution: avaGradesReport.sourceInstitution,
                courseId: avaGradesReport.courseId,
                courseFullname: avaGradesReport.courseFullname,
                courseShortname: avaGradesReport.courseShortname,
                userId: avaGradesReport.userId,
                userIdentification: avaGradesReport.userIdentification,
                userUsername: avaGradesReport.userUsername,
                studentName: avaGradesReport.studentName,
                userEmail: avaGradesReport.userEmail,
                userPhone1: avaGradesReport.userPhone1,
                userPhone2: avaGradesReport.userPhone2,
                enrolmentStatus: avaGradesReport.enrolmentStatus,
                cursoPerfil: avaGradesReport.cursoPerfil,
                periodoPerfil: avaGradesReport.periodoPerfil,
                unidadeFisica: avaGradesReport.unidadeFisica,
                periodo: avaGradesReport.periodo,
                fase1: avaGradesReport.fase1,
                fase2: avaGradesReport.fase2,
                fase3: avaGradesReport.fase3,
                media: avaGradesReport.media,
                customCourse: avaGradesReport.customCourse,
                lastaccess: avaGradesReport.lastaccess,
                updatedAt: avaGradesReport.updatedAt,
                // Joined Progress / Activities & Notes
                listaFase1: sql<string>`coalesce(nullif(${avaGradesReport.listaFase1}, ''), ${avaProgressReport.listaFase1})`,
                listaFase2: sql<string>`coalesce(nullif(${avaGradesReport.listaFase2}, ''), ${avaProgressReport.listaFase2})`,
                listaFase3: sql<string>`coalesce(nullif(${avaGradesReport.listaFase3}, ''), ${avaProgressReport.listaFase3})`,
                listaNotas: avaGradesReport.listaNotas,
                progressoFase1: avaProgressReport.fase1,
                progressoFase2: avaProgressReport.fase2,
                progressoFase3: avaProgressReport.fase3,
                progressoTotal: avaProgressReport.progressoTotal,
              })

              .from(avaGradesReport)
              .leftJoin(avaProgressReport, joinCondition)
              .where(whereClause)
              .orderBy(
                avaGradesReport.studentName,
                avaGradesReport.courseFullname,
                avaGradesReport.id,
              )
              .limit(size)
              .offset(offset)
          : [];

      const data = pageRows.map((row) => {
        const f1Norm = getNormalizedGrade(row.fase1);
        const f2Norm = getNormalizedGrade(row.fase2);
        const f3Norm = getNormalizedGrade(row.fase3);
        const mediaNorm = getNormalizedGrade(row.media);

        return {
          ...row,
          fase1: f1Norm !== null ? String(f1Norm) : row.fase1,
          fase2: f2Norm !== null ? String(f2Norm) : row.fase2,
          fase3: f3Norm !== null ? String(f3Norm) : row.fase3,
          media: mediaNorm !== null ? String(mediaNorm) : row.media,
          diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
        };
      });

      // 3. Agregações estatísticas gerais via SQL
      const [statsRes] = await this.db
        .select({
          avgMedia: sql<number>`avg(nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF1: sql<number>`avg(nullif(regexp_replace(${avaGradesReport.fase1}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF2: sql<number>`avg(nullif(regexp_replace(${avaGradesReport.fase2}, '[^0-9.]', '', 'g'), '')::numeric)`,
          avgF3: sql<number>`avg(nullif(regexp_replace(${avaGradesReport.fase3}, '[^0-9.]', '', 'g'), '')::numeric)`,
          approvedCount: sql<number>`count(case when (nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric) >= 60 then 1 end)`,
          belowExpectedCount: sql<number>`count(case when (nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric) < 60 then 1 end)`,
          criticalCount: sql<number>`count(case when (nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric) < 30 then 1 end)`,
          semNotaCount: sql<number>`count(case when nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '') is null then 1 end)`,
          matSemAcesso: sql<number>`count(case when lower(trim(coalesce(${avaGradesReport.lastaccess}, ''))) in ('nunca acessou', 'sem acesso', '', 'none', 'nulo', '-') then 1 end)`,
          uniqueStudents: sql<number>`count(distinct coalesce(nullif(${avaGradesReport.userIdentification}, ''), ${avaGradesReport.studentName}))`,
          uniqueDisciplines: sql<number>`count(distinct ${avaGradesReport.courseFullname})`,
        })
        .from(avaGradesReport)
        .where(whereClause);

      // 4. Ranking de melhores e piores disciplinas via GROUP BY SQL
      const coursesRes = await this.db
        .select({
          name: avaGradesReport.courseFullname,
          average: sql<number>`round(avg(nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric), 1)`,
        })
        .from(avaGradesReport)
        .where(whereClause)
        .groupBy(avaGradesReport.courseFullname)
        .having(
          sql`avg(nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric) is not null`,
        )
        .limit(100);

      const courses = coursesRes.map((c) => ({
        name: c.name || 'Disciplina',
        average: Number(c.average || 0),
      }));

      const worstCourses = [...courses]
        .sort((a, b) => a.average - b.average)
        .slice(0, 5);
      const bestCourses = [...courses]
        .sort((a, b) => b.average - a.average)
        .slice(0, 5);

      const avg_total = statsRes?.avgMedia
        ? Number(Number(statsRes.avgMedia).toFixed(1))
        : 0;
      const avg_f1 = statsRes?.avgF1
        ? Number(Number(statsRes.avgF1).toFixed(1))
        : 0;
      const avg_f2 = statsRes?.avgF2
        ? Number(Number(statsRes.avgF2).toFixed(1))
        : 0;
      const avg_f3 = statsRes?.avgF3
        ? Number(Number(statsRes.avgF3).toFixed(1))
        : 0;

      const approved_count = Number(statsRes?.approvedCount || 0);
      const below_expected_count = Number(statsRes?.belowExpectedCount || 0);
      const critical_count = Number(statsRes?.criticalCount || 0);
      const sem_nota_count = Number(statsRes?.semNotaCount || 0);
      const count_mat_sem_acesso = Number(statsRes?.matSemAcesso || 0);
      const total_alunos_unicos = Number(statsRes?.uniqueStudents || 0);
      const total_disciplines = Number(statsRes?.uniqueDisciplines || 0);

      return {
        page,
        size,
        total_records,
        total_pages,
        data,
        average_media: avg_total,
        average_fase1: avg_f1,
        average_fase2: avg_f2,
        average_fase3: avg_f3,
        percent_acima_aprovacao:
          total_records > 0
            ? Math.round((approved_count / total_records) * 100)
            : 0,
        below_expected: below_expected_count,
        average_below_expected:
          total_records > 0
            ? Math.round((below_expected_count / total_records) * 100)
            : 0,
        f1_below_percent: 0,
        f2_below_percent: 0,
        f3_below_percent: 0,
        percent_critical:
          total_records > 0
            ? Math.round((critical_count / total_records) * 100)
            : 0,
        f1_crit_percent: 0,
        f2_crit_percent: 0,
        f3_crit_percent: 0,
        count_mat_sem_acesso,
        percent_mat_sem_acesso:
          total_records > 0
            ? Math.round((count_mat_sem_acesso / total_records) * 100)
            : 0,
        count_alunos_sem_acesso: count_mat_sem_acesso,
        percent_alunos_sem_acesso:
          total_alunos_unicos > 0
            ? Math.round((count_mat_sem_acesso / total_alunos_unicos) * 100)
            : 0,
        total_alunos_unicos,
        percent_sem_acesso_nota_critica: 0,
        mediana: avg_total,
        nota_minima: 0,
        nota_maxima: 100,
        approved_percent:
          total_records > 0
            ? Math.round((approved_count / total_records) * 100)
            : 0,
        reproved_percent:
          total_records > 0
            ? Math.round((below_expected_count / total_records) * 100)
            : 0,
        sem_nota_percent:
          total_records > 0
            ? Math.round((sem_nota_count / total_records) * 100)
            : 0,
        histogram_percents: {
          range_0_3:
            total_records > 0
              ? Math.round((critical_count / total_records) * 100)
              : 0,
          range_3_5: 0,
          range_5_6: 0,
          range_6_7: 0,
          range_7_8: 0,
          range_8_9: 0,
          range_9_10:
            total_records > 0
              ? Math.round((approved_count / total_records) * 100)
              : 0,
        },
        total_disciplines,
        critical_disciplines: courses.filter((c) => c.average < 60).length,
        excellent_disciplines: courses.filter((c) => c.average >= 80).length,
        worstCourses,
        bestCourses,
        count_critical_grade: below_expected_count,
        count_multiple_fail: 0,
        count_no_grade: sem_nota_count,
      };
    } catch (error) {
      console.error('Erro em getGradesData:', error);
      throw new Error('Falha ao buscar dados de notas');
    }
  }

  async exportGradesData(user: SessionUser, filters: any) {
    await this.assertAvaAccess(user);

    try {
      const whereClause = this.buildGradesConditions(filters);
      const rawData = await this.db
        .select()
        .from(avaGradesReport)
        .where(whereClause)
        .orderBy(avaGradesReport.studentName, avaGradesReport.courseFullname)
        .limit(20000); // Teto de segurança para exportação

      return rawData.map((row) => ({
        ...row,
        diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
      }));
    } catch (error) {
      console.error('Erro ao exportar dados de notas:', error);
      throw new Error('Falha ao exportar dados');
    }
  }

  private buildConsolidatedConditions(
    filters: any,
    matchingCursosForUt?: string[] | null,
  ) {
    const conditions: any[] = [];
    const sourceInstitution = filters.sourceInstitution || 'ead';
    conditions.push(
      eq(avaConsolidatedReport.sourceInstitution, sourceInstitution),
    );

    if (filters.aluno)
      conditions.push(ilike(avaConsolidatedReport.aluno, `%${filters.aluno}%`));
    if (filters.matricula)
      conditions.push(
        ilike(avaConsolidatedReport.matricula, `%${filters.matricula}%`),
      );
    if (filters.usuario)
      conditions.push(
        ilike(avaConsolidatedReport.usuario, `%${filters.usuario}%`),
      );
    if (filters.curso)
      conditions.push(
        or(
          ilike(avaConsolidatedReport.curso, `%${filters.curso}%`),
          ilike(avaConsolidatedReport.cursoPerfil, `%${filters.curso}%`),
        ),
      );
    if (filters.curso_perfil)
      conditions.push(
        ilike(avaConsolidatedReport.cursoPerfil, `%${filters.curso_perfil}%`),
      );
    if (filters.unidade_fisica)
      conditions.push(
        ilike(
          avaConsolidatedReport.unidadeFisica,
          `%${filters.unidade_fisica}%`,
        ),
      );
    if (filters.enrolment_status)
      conditions.push(
        this.buildEnrolmentStatusCondition(
          avaConsolidatedReport.enrolmentStatus,
          filters.enrolment_status,
        ),
      );

    const periodoFilter =
      filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
    if (periodoFilter)
      conditions.push(
        ilike(avaConsolidatedReport.periodo, `%${periodoFilter}%`),
      );

    if (filters.search) {
      const s = `%${filters.search}%`;
      conditions.push(
        or(
          ilike(avaConsolidatedReport.aluno, s),
          ilike(avaConsolidatedReport.matricula, s),
          ilike(avaConsolidatedReport.usuario, s),
          ilike(avaConsolidatedReport.curso, s),
          ilike(avaConsolidatedReport.cursoPerfil, s),
        ),
      );
    }

    const acesso_value = filters.lastaccess;
    if (acesso_value === 'sem_acesso') {
      conditions.push(
        or(
          isNull(avaConsolidatedReport.lastaccess),
          inArray(
            sql`lower(trim(coalesce(${avaConsolidatedReport.lastaccess}, '')))`,
            this.termosSemAcesso,
          ),
        ),
      );
    } else if (acesso_value === 'com_acesso') {
      conditions.push(
        and(
          isNotNull(avaConsolidatedReport.lastaccess),
          not(
            inArray(
              sql`lower(trim(coalesce(${avaConsolidatedReport.lastaccess}, '')))`,
              this.termosSemAcesso,
            ),
          ),
        ),
      );
    } else if (acesso_value) {
      conditions.push(
        ilike(avaConsolidatedReport.lastaccess, `%${acesso_value}%`),
      );
    }

    const buildNumericProgressExpr = (column: any) =>
      sql`coalesce(nullif(regexp_replace(${column}, '[^0-9.]', '', 'g'), ''), '0')::numeric`;

    const fase1Filter = String(filters.progresso_fase1 || '')
      .trim()
      .toLowerCase();
    const fase1Expr = buildNumericProgressExpr(
      avaConsolidatedReport.progressoFase1,
    );
    if (fase1Filter === 'abaixo_100') {
      conditions.push(sql`${fase1Expr} < 100`);
    } else if (fase1Filter === 'zero') {
      conditions.push(sql`${fase1Expr} = 0`);
    } else if (fase1Filter === 'concluido') {
      conditions.push(sql`${fase1Expr} >= 100`);
    }

    const fase2Filter = String(filters.progresso_fase2 || '')
      .trim()
      .toLowerCase();
    const fase2Expr = buildNumericProgressExpr(
      avaConsolidatedReport.progressoFase2,
    );
    if (fase2Filter === 'abaixo_88') {
      conditions.push(sql`${fase2Expr} < 88`);
    } else if (fase2Filter === 'concluido') {
      conditions.push(sql`${fase2Expr} >= 88`);
    }

    const fase3Filter = String(filters.progresso_fase3 || '')
      .trim()
      .toLowerCase();
    const fase3Expr = buildNumericProgressExpr(
      avaConsolidatedReport.progressoFase3,
    );
    if (fase3Filter === 'abaixo_100') {
      conditions.push(sql`${fase3Expr} < 100`);
    } else if (fase3Filter === 'concluido') {
      conditions.push(sql`${fase3Expr} >= 100`);
    }

    if (String(sourceInstitution).toLowerCase() === 'ead') {
      const tipoTurma = String(filters.tipo_turma || '')
        .trim()
        .toLowerCase();
      if (tipoTurma === 'especial') {
        conditions.push(
          sql`lower(coalesce(${avaConsolidatedReport.subcategoria}, '')) LIKE '%especia%'`,
        );
      } else if (tipoTurma === 'regular') {
        conditions.push(
          sql`lower(coalesce(${avaConsolidatedReport.subcategoria}, '')) LIKE '%regular%'`,
        );
      }

      if (matchingCursosForUt !== null && matchingCursosForUt !== undefined) {
        if (matchingCursosForUt.length > 0) {
          conditions.push(
            inArray(avaConsolidatedReport.curso, matchingCursosForUt),
          );
        } else {
          conditions.push(sql`1 = 0`);
        }
      }

      const vaPendencies = parseVaPendencyFilters(filters.pendencia_va);
      for (const pendency of vaPendencies) {
        if (pendency === 'va1') {
          conditions.push(
            buildVaPendencyCondition(
              avaConsolidatedReport.notasListaFase1,
              avaConsolidatedReport.progressoListaFase1,
              '(1ª\\s*verific|1ª\\s*va|va\\s*1)',
            ),
          );
        } else if (pendency === 'va2_obj') {
          conditions.push(
            buildVaPendencyCondition(
              avaConsolidatedReport.notasListaFase2,
              avaConsolidatedReport.progressoListaFase2,
              '(2ª\\s*verific|2ª\\s*va|va\\s*2)[^|:]*ob[ej]{2}tiv',
            ),
          );
        } else if (pendency === 'va2_sub') {
          conditions.push(
            buildVaPendencyCondition(
              avaConsolidatedReport.notasListaFase2,
              avaConsolidatedReport.progressoListaFase2,
              '(2ª\\s*verific|2ª\\s*va|va\\s*2)[^|:]*subjetiv',
            ),
          );
        } else if (pendency === 'va3') {
          conditions.push(
            buildVaPendencyCondition(
              avaConsolidatedReport.notasListaFase3,
              avaConsolidatedReport.progressoListaFase3,
              '(3ª\\s*verific|3ª\\s*va|va\\s*3)',
            ),
          );
        }
      }
    }

    return and(...conditions);
  }

  private async getEadCourseUtMap(
    sourceInstitution: string,
    periodoFilter?: string,
  ): Promise<Array<{ curso: string; unidadesTematicas: number }>> {
    const cacheKey = `ava:dropdowns:ut-map:${sourceInstitution}:${periodoFilter || 'all'}`;
    const compute = async () => {
      const baseConditions: any[] = [
        eq(avaConsolidatedReport.sourceInstitution, sourceInstitution),
      ];
      if (periodoFilter) {
        baseConditions.push(
          ilike(avaConsolidatedReport.periodo, `%${periodoFilter}%`),
        );
      }

      const rows = await this.db
        .select({
          curso: avaConsolidatedReport.curso,
          progressoListaFase1: sql<
            string | null
          >`max(${avaConsolidatedReport.progressoListaFase1})`,
          progressoListaFase2: sql<
            string | null
          >`max(${avaConsolidatedReport.progressoListaFase2})`,
          progressoListaFase3: sql<
            string | null
          >`max(${avaConsolidatedReport.progressoListaFase3})`,
          notasListaFase1: sql<
            string | null
          >`max(${avaConsolidatedReport.notasListaFase1})`,
          notasListaFase2: sql<
            string | null
          >`max(${avaConsolidatedReport.notasListaFase2})`,
          notasListaFase3: sql<
            string | null
          >`max(${avaConsolidatedReport.notasListaFase3})`,
        })
        .from(avaConsolidatedReport)
        .where(and(...baseConditions))
        .groupBy(avaConsolidatedReport.curso);

      return (Array.isArray(rows) ? rows : [])
        .filter((r) => Boolean(r.curso))
        .map((r) => ({
          curso: r.curso as string,
          unidadesTematicas: countUnidadesTematicas(
            r.progressoListaFase1,
            r.progressoListaFase2,
            r.progressoListaFase3,
            r.notasListaFase1,
            r.notasListaFase2,
            r.notasListaFase3,
          ),
        }));
    };

    return this.cacheService
      ? this.cacheService.wrap(cacheKey, compute, 300)
      : compute();
  }

  private async resolveConsolidatedWhereClause(filters: any) {
    const { whereClause } =
      await this.resolveConsolidatedWhereClauseWithUtMap(filters);
    return whereClause;
  }

  private async resolveConsolidatedWhereClauseWithUtMap(filters: any): Promise<{
    whereClause: any;
    utMap: Array<{ curso: string; unidadesTematicas: number }> | null;
  }> {
    const sourceInstitution = String(filters.sourceInstitution || 'ead');
    const isEad = sourceInstitution.toLowerCase() === 'ead';
    const rawUt =
      filters.unidades_tematicas !== undefined &&
      filters.unidades_tematicas !== null &&
      String(filters.unidades_tematicas).trim() !== ''
        ? Number(filters.unidades_tematicas)
        : NaN;

    let utMap: Array<{ curso: string; unidadesTematicas: number }> | null =
      null;
    let matchingCursosForUt: string[] | null = null;
    if (isEad && Number.isInteger(rawUt) && rawUt >= 0) {
      const periodoFilter =
        filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
      utMap = await this.getEadCourseUtMap(sourceInstitution, periodoFilter);
      matchingCursosForUt = utMap
        .filter((item) => item.unidadesTematicas === rawUt)
        .map((item) => item.curso);
    }

    return {
      whereClause: this.buildConsolidatedConditions(
        filters,
        matchingCursosForUt,
      ),
      utMap,
    };
  }

  private buildConsolidatedStatsCacheKey(
    filters: Record<string, any> = {},
  ): string {
    const normalized: Record<string, string> = {};
    const ignored = new Set(['page', 'size']);
    for (const key of Object.keys(filters).sort()) {
      if (ignored.has(key)) continue;
      const val = filters[key];
      if (val === undefined || val === null || String(val).trim() === '') {
        continue;
      }
      normalized[key] = String(val).trim();
    }
    return `ava:consolidated:stats:${JSON.stringify(normalized)}`;
  }

  async getConsolidatedData(
    user: SessionUser,
    page: number,
    size: number,
    filters: any,
  ) {
    await this.assertAvaAccess(user);

    try {
      const { whereClause, utMap: resolvedUtMap } =
        await this.resolveConsolidatedWhereClauseWithUtMap(filters);
      const offset = (page - 1) * size;
      const sourceInstitution = filters.sourceInstitution || 'ead';

      const statsCacheKey = this.buildConsolidatedStatsCacheKey({
        ...filters,
        sourceInstitution,
      });
      const computeStats = async () => {
        const [res] = await this.db
          .select({
            totalRecords: sql<number>`count(*)`,
            avgProgress: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.progressoTotal}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgProgF1: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.progressoFase1}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgProgF2: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.progressoFase2}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgProgF3: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.progressoFase3}, '[^0-9.]', '', 'g'), '')::numeric)`,

            avgGrade: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.mediaFinal}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgNotaF1: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.notaFase1}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgNotaF2: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.notaFase2}, '[^0-9.]', '', 'g'), '')::numeric)`,
            avgNotaF3: sql<number>`avg(nullif(regexp_replace(${avaConsolidatedReport.notaFase3}, '[^0-9.]', '', 'g'), '')::numeric)`,

            belowApproval: sql<number>`count(case when (nullif(regexp_replace(${avaConsolidatedReport.mediaFinal}, '[^0-9.]', '', 'g'), '')::numeric) < 60 then 1 end)`,
            aboveApproval: sql<number>`count(case when (nullif(regexp_replace(${avaConsolidatedReport.mediaFinal}, '[^0-9.]', '', 'g'), '')::numeric) >= 60 then 1 end)`,
            onTrackProgress: sql<number>`count(case when (nullif(regexp_replace(${avaConsolidatedReport.progressoTotal}, '[^0-9.]', '', 'g'), '')::numeric) >= 70 then 1 end)`,
            noAccessCount: sql<number>`count(case when lower(trim(coalesce(${avaConsolidatedReport.lastaccess}, ''))) in ('nunca acessou', 'sem acesso', '', 'none', 'nulo', '-') then 1 end)`,
            fase1Below100Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then coalesce(nullif(${avaConsolidatedReport.alunoId}, ''), ${avaConsolidatedReport.matricula}) end)`,
            fase1ZeroStudents: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric = 0 then coalesce(nullif(${avaConsolidatedReport.alunoId}, ''), ${avaConsolidatedReport.matricula}) end)`,
            fase2Below88Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase2}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 88 then coalesce(nullif(${avaConsolidatedReport.alunoId}, ''), ${avaConsolidatedReport.matricula}) end)`,
            fase3Below100Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase3}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then coalesce(nullif(${avaConsolidatedReport.alunoId}, ''), ${avaConsolidatedReport.matricula}) end)`,
            fase1Below100Records: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then 1 end)`,
            fase1ZeroRecords: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric = 0 then 1 end)`,
            fase2Below88Records: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase2}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 88 then 1 end)`,
            fase3Below100Records: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaConsolidatedReport.progressoFase3}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then 1 end)`,
            uniqueStudents: sql<number>`count(distinct coalesce(nullif(${avaConsolidatedReport.alunoId}, ''), ${avaConsolidatedReport.matricula}))`,
            uniqueDisciplines: sql<number>`count(distinct ${avaConsolidatedReport.curso})`,
            lastSync: sql<string>`max(${avaConsolidatedReport.updatedAt})`,
          })
          .from(avaConsolidatedReport)
          .where(whereClause);
        return res;
      };

      // Executa busca da página, estatísticas (com cache de 120s) e dropdowns em PARALELO
      const [pageRows, statsRes, dropdowns] = await Promise.all([
        this.db
          .select({
            id: avaConsolidatedReport.id,
            alunoId: avaConsolidatedReport.alunoId,
            matricula: avaConsolidatedReport.matricula,
            usuario: avaConsolidatedReport.usuario,
            aluno: avaConsolidatedReport.aluno,
            email: avaConsolidatedReport.email,
            userPhone1: avaConsolidatedReport.userPhone1,
            periodo: avaConsolidatedReport.periodo,
            curso: avaConsolidatedReport.curso,
            subcategoria: avaConsolidatedReport.subcategoria,
            cursoPerfil: avaConsolidatedReport.cursoPerfil,
            periodoPerfil: avaConsolidatedReport.periodoPerfil,
            unidadeFisica: avaConsolidatedReport.unidadeFisica,
            enrolmentStatus: avaConsolidatedReport.enrolmentStatus,
            lastaccess: avaConsolidatedReport.lastaccess,
            diasSemAcesso: avaConsolidatedReport.diasSemAcesso,
            // Progresso
            progressoFase1: avaConsolidatedReport.progressoFase1,
            progressoFase2: avaConsolidatedReport.progressoFase2,
            progressoFase3: avaConsolidatedReport.progressoFase3,
            progressoTotal: avaConsolidatedReport.progressoTotal,
            progressoListaFase1: avaConsolidatedReport.progressoListaFase1,
            progressoListaFase2: avaConsolidatedReport.progressoListaFase2,
            progressoListaFase3: avaConsolidatedReport.progressoListaFase3,
            listaFase1: avaConsolidatedReport.progressoListaFase1,
            listaFase2: avaConsolidatedReport.progressoListaFase2,
            listaFase3: avaConsolidatedReport.progressoListaFase3,
            sourceInstitution: avaConsolidatedReport.sourceInstitution,
            // Notas
            gradeId: avaConsolidatedReport.gradeId,
            notaFase1: avaConsolidatedReport.notaFase1,
            notaFase2: avaConsolidatedReport.notaFase2,
            notaFase3: avaConsolidatedReport.notaFase3,
            mediaFinal: avaConsolidatedReport.mediaFinal,
            notasListaFase1: avaConsolidatedReport.notasListaFase1,
            notasListaFase2: avaConsolidatedReport.notasListaFase2,
            notasListaFase3: avaConsolidatedReport.notasListaFase3,
            listaNotas: avaConsolidatedReport.listaNotas,
          })
          .from(avaConsolidatedReport)
          .where(whereClause)
          .orderBy(
            avaConsolidatedReport.aluno,
            avaConsolidatedReport.curso,
            avaConsolidatedReport.id,
          )
          .limit(size)
          .offset(offset),
        this.cacheService
          ? this.cacheService.wrap(statsCacheKey, computeStats, 120)
          : computeStats(),
        this.getCachedDropdownOptions(sourceInstitution),
      ]);

      const total_records = Number((statsRes as any)?.totalRecords || 0);
      const total_pages = Math.ceil(total_records / size) || 1;

      const isEad = sourceInstitution.toLowerCase() === 'ead';
      let courseUtMap = new Map<string, number>();
      if (isEad) {
        const periodoFilter =
          filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
        const utEntries =
          resolvedUtMap ??
          (await this.getEadCourseUtMap(sourceInstitution, periodoFilter));
        courseUtMap = new Map(
          utEntries.map((entry) => [entry.curso, entry.unidadesTematicas]),
        );
      }

      const data = pageRows.map((row) => {
        const metadata = isEad ? this.buildEadCourseMetadata(row) : undefined;
        if (metadata && row.curso && courseUtMap.has(row.curso)) {
          metadata.unidadesTematicas = courseUtMap.get(row.curso)!;
        }
        return {
          ...row,
          diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
          notaFase1: row.notaFase1 ?? '-',
          notaFase2: row.notaFase2 ?? '-',
          notaFase3: row.notaFase3 ?? '-',
          mediaFinal: row.mediaFinal ?? '-',
          ...(metadata ?? {}),
        };
      });

      const now = new Date();
      const nextSyncDate = new Date(now);
      nextSyncDate.setHours(now.getHours() + 1, 0, 0, 0);

      const rawLastSync = statsRes?.lastSync;
      const lastSyncIso = rawLastSync
        ? new Date(rawLastSync).toISOString()
        : null;

      return {
        page,
        size,
        total_records,
        total_pages,
        data,
        last_sync: lastSyncIso,
        next_sync: nextSyncDate.toISOString(),
        average_progress: statsRes?.avgProgress
          ? Math.round(Number(statsRes.avgProgress))
          : 0,
        average_fase1: statsRes?.avgProgF1
          ? Math.round(Number(statsRes.avgProgF1))
          : 0,
        average_fase2: statsRes?.avgProgF2
          ? Math.round(Number(statsRes.avgProgF2))
          : 0,
        average_fase3: statsRes?.avgProgF3
          ? Math.round(Number(statsRes.avgProgF3))
          : 0,
        average_grade: statsRes?.avgGrade
          ? Number(Number(statsRes.avgGrade).toFixed(1))
          : 0,
        average_nota_fase1: statsRes?.avgNotaF1
          ? Number(Number(statsRes.avgNotaF1).toFixed(1))
          : 0,
        average_nota_fase2: statsRes?.avgNotaF2
          ? Number(Number(statsRes.avgNotaF2).toFixed(1))
          : 0,
        average_nota_fase3: statsRes?.avgNotaF3
          ? Number(Number(statsRes.avgNotaF3).toFixed(1))
          : 0,
        below_approval: Number(statsRes?.belowApproval || 0),
        above_approval: Number(statsRes?.aboveApproval || 0),
        on_track_progress: Number(statsRes?.onTrackProgress || 0),
        no_access_count: Number(statsRes?.noAccessCount || 0),
        fase1_alunos_abaixo_100: Number(statsRes?.fase1Below100Students || 0),
        fase1_alunos_zero: Number(statsRes?.fase1ZeroStudents || 0),
        fase2_alunos_abaixo_88: Number(statsRes?.fase2Below88Students || 0),
        fase3_alunos_abaixo_100: Number(statsRes?.fase3Below100Students || 0),
        fase1_matriculas_abaixo_100: Number(
          statsRes?.fase1Below100Records || 0,
        ),
        fase1_matriculas_zero: Number(statsRes?.fase1ZeroRecords || 0),
        fase2_matriculas_abaixo_88: Number(statsRes?.fase2Below88Records || 0),
        fase3_matriculas_abaixo_100: Number(
          statsRes?.fase3Below100Records || 0,
        ),
        total_alunos_unicos: Number(statsRes?.uniqueStudents || 0),
        total_disciplinas: Number(statsRes?.uniqueDisciplines || 0),
        unique_periodos: dropdowns.periodos,
        unique_cursos: dropdowns.cursos,
        unique_polos: dropdowns.polos,
      };
    } catch (error) {
      console.error('Erro em getConsolidatedData:', error);
      throw new Error('Falha ao buscar dados consolidados do AVA');
    }
  }

  private buildEadCourseMetadata(row: {
    subcategoria?: string | null;
    progressoListaFase1?: string | null;
    progressoListaFase2?: string | null;
    progressoListaFase3?: string | null;
    notasListaFase1?: string | null;
    notasListaFase2?: string | null;
    notasListaFase3?: string | null;
  }) {
    return {
      tipoTurma: resolveTipoTurmaEad(row.subcategoria),
      unidadesTematicas: countUnidadesTematicas(
        row.progressoListaFase1,
        row.progressoListaFase2,
        row.progressoListaFase3,
        row.notasListaFase1,
        row.notasListaFase2,
        row.notasListaFase3,
      ),
    };
  }

  async getConsolidatedExportData(user: SessionUser, filters: any) {
    await this.assertAvaAccess(user);

    try {
      const { whereClause, utMap: resolvedUtMap } =
        await this.resolveConsolidatedWhereClauseWithUtMap(filters);
      const sourceInstitution = String(filters.sourceInstitution || 'ead');
      const isEad = sourceInstitution.toLowerCase() === 'ead';

      const rawData = await this.db
        .select({
          id: avaConsolidatedReport.id,
          sourceInstitution: avaConsolidatedReport.sourceInstitution,
          alunoId: avaConsolidatedReport.alunoId,
          matricula: avaConsolidatedReport.matricula,
          usuario: avaConsolidatedReport.usuario,
          aluno: avaConsolidatedReport.aluno,
          email: avaConsolidatedReport.email,
          userPhone1: avaConsolidatedReport.userPhone1,
          periodo: avaConsolidatedReport.periodo,
          curso: avaConsolidatedReport.curso,
          subcategoria: avaConsolidatedReport.subcategoria,
          cursoPerfil: avaConsolidatedReport.cursoPerfil,
          periodoPerfil: avaConsolidatedReport.periodoPerfil,
          unidadeFisica: avaConsolidatedReport.unidadeFisica,
          enrolmentStatus: avaConsolidatedReport.enrolmentStatus,
          lastaccess: avaConsolidatedReport.lastaccess,
          // Progresso
          progressoFase1: avaConsolidatedReport.progressoFase1,
          progressoFase2: avaConsolidatedReport.progressoFase2,
          progressoFase3: avaConsolidatedReport.progressoFase3,
          progressoTotal: avaConsolidatedReport.progressoTotal,
          progressoListaFase1: avaConsolidatedReport.progressoListaFase1,
          progressoListaFase2: avaConsolidatedReport.progressoListaFase2,
          progressoListaFase3: avaConsolidatedReport.progressoListaFase3,
          // Notas
          notaFase1: avaConsolidatedReport.notaFase1,
          notaFase2: avaConsolidatedReport.notaFase2,
          notaFase3: avaConsolidatedReport.notaFase3,
          mediaFinal: avaConsolidatedReport.mediaFinal,
          notasListaFase1: avaConsolidatedReport.notasListaFase1,
          notasListaFase2: avaConsolidatedReport.notasListaFase2,
          notasListaFase3: avaConsolidatedReport.notasListaFase3,
        })
        .from(avaConsolidatedReport)
        .where(whereClause)
        .orderBy(avaConsolidatedReport.aluno, avaConsolidatedReport.curso)
        .limit(25000);

      let courseUtMap = new Map<string, number>();
      if (isEad) {
        const periodoFilter =
          filters.periodo !== undefined ? filters.periodo : getDefaultPeriod();
        const utEntries =
          resolvedUtMap ??
          (await this.getEadCourseUtMap(sourceInstitution, periodoFilter));
        courseUtMap = new Map(
          utEntries.map((entry) => [entry.curso, entry.unidadesTematicas]),
        );
      }

      return rawData.map((row) => {
        const {
          progressoListaFase1,
          progressoListaFase2,
          progressoListaFase3,
          notasListaFase1,
          notasListaFase2,
          notasListaFase3,
          ...rest
        } = row;
        const metadata = isEad
          ? this.buildEadCourseMetadata({
              subcategoria: row.subcategoria,
              progressoListaFase1,
              progressoListaFase2,
              progressoListaFase3,
              notasListaFase1,
              notasListaFase2,
              notasListaFase3,
            })
          : undefined;
        if (metadata && row.curso && courseUtMap.has(row.curso)) {
          metadata.unidadesTematicas = courseUtMap.get(row.curso)!;
        }
        return {
          ...rest,
          diasSemAcesso: this.calculateDiasSemAcesso(row.lastaccess),
          notaFase1: row.notaFase1 ?? '-',
          notaFase2: row.notaFase2 ?? '-',
          notaFase3: row.notaFase3 ?? '-',
          mediaFinal: row.mediaFinal ?? '-',
          ...(metadata ?? {}),
        };
      });
    } catch (error) {
      console.error('Erro ao exportar dados consolidados:', error);
      throw new Error('Falha ao exportar dados consolidados');
    }
  }

  async getAvaDashboardStats(user: SessionUser) {
    await this.assertAvaAccess(user);

    const computeDashboardStats = async () => {
      try {
        const [progressStatsRes, gradeStatsRes] = await Promise.all([
          this.db
            .select({
              sourceInstitution: avaProgressReport.sourceInstitution,
              totalStudents: sql<number>`count(*)`,
              validProgressCount: sql<number>`count(nullif(regexp_replace(${avaProgressReport.progressoTotal}, '[^0-9.]', '', 'g'), ''))`,
              avgProgress: sql<number>`avg(nullif(regexp_replace(${avaProgressReport.progressoTotal}, '[^0-9.]', '', 'g'), '')::numeric)`,
              noAccessCount: sql<number>`count(case when lower(trim(coalesce(${avaProgressReport.lastaccess}, ''))) in ('nunca acessou', 'sem acesso', '', 'none', 'nulo', '-') or (coalesce(${avaProgressReport.diasSemAcesso}, '') ~ '^[0-9]+$' and ${avaProgressReport.diasSemAcesso}::integer > 14) then 1 end)`,
              fase1Below100Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then coalesce(nullif(${avaProgressReport.alunoId}, ''), ${avaProgressReport.matricula}) end)`,
              fase1ZeroStudents: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric = 0 then coalesce(nullif(${avaProgressReport.alunoId}, ''), ${avaProgressReport.matricula}) end)`,
              fase2Below88Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaProgressReport.fase2}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 88 then coalesce(nullif(${avaProgressReport.alunoId}, ''), ${avaProgressReport.matricula}) end)`,
              fase3Below100Students: sql<number>`count(distinct case when coalesce(nullif(regexp_replace(${avaProgressReport.fase3}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then coalesce(nullif(${avaProgressReport.alunoId}, ''), ${avaProgressReport.matricula}) end)`,
              fase1Below100Count: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then 1 end)`,
              fase1ZeroCount: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaProgressReport.fase1}, '[^0-9.]', '', 'g'), ''), '0')::numeric = 0 then 1 end)`,
              fase2Below88Count: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaProgressReport.fase2}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 88 then 1 end)`,
              fase3Below100Count: sql<number>`count(case when coalesce(nullif(regexp_replace(${avaProgressReport.fase3}, '[^0-9.]', '', 'g'), ''), '0')::numeric < 100 then 1 end)`,
              lastSync: sql<Date>`max(${avaProgressReport.updatedAt})`,
            })
            .from(avaProgressReport)
            .groupBy(avaProgressReport.sourceInstitution),

          this.db
            .select({
              sourceInstitution: avaGradesReport.sourceInstitution,
              validGradesCount: sql<number>`count(nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), ''))`,
              avgGrade: sql<number>`avg(nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric)`,
              belowApprovalCount: sql<number>`count(case when (nullif(regexp_replace(${avaGradesReport.media}, '[^0-9.]', '', 'g'), '')::numeric) < 60 then 1 end)`,
              lastSync: sql<Date>`max(${avaGradesReport.updatedAt})`,
            })
            .from(avaGradesReport)
            .groupBy(avaGradesReport.sourceInstitution),
        ]);

        const progressMap = new Map(
          progressStatsRes.map((r) => [r.sourceInstitution?.toLowerCase(), r]),
        );
        const gradeMap = new Map(
          gradeStatsRes.map((r) => [r.sourceInstitution?.toLowerCase(), r]),
        );

        let totalStudents = 0;
        let totalProgressWeighted = 0;
        let totalValidProgress = 0;
        let totalNoAccess = 0;
        let totalFase1Below100Students = 0;
        let totalFase1ZeroStudents = 0;
        let totalFase2Below88Students = 0;
        let totalFase3Below100Students = 0;
        let totalFase1Below100Count = 0;
        let totalFase1ZeroCount = 0;
        let totalFase2Below88Count = 0;
        let totalFase3Below100Count = 0;

        for (const p of progressStatsRes) {
          const count = Number(p.totalStudents || 0);
          const validCount = Number(p.validProgressCount || 0);
          const avg = Number(p.avgProgress || 0);
          totalStudents += count;
          totalValidProgress += validCount;
          totalProgressWeighted += avg * validCount;
          totalNoAccess += Number(p.noAccessCount || 0);
          totalFase1Below100Students += Number(p.fase1Below100Students || 0);
          totalFase1ZeroStudents += Number(p.fase1ZeroStudents || 0);
          totalFase2Below88Students += Number(p.fase2Below88Students || 0);
          totalFase3Below100Students += Number(p.fase3Below100Students || 0);
          totalFase1Below100Count += Number(p.fase1Below100Count || 0);
          totalFase1ZeroCount += Number(p.fase1ZeroCount || 0);
          totalFase2Below88Count += Number(p.fase2Below88Count || 0);
          totalFase3Below100Count += Number(p.fase3Below100Count || 0);
        }

        let totalGradeWeighted = 0;
        let totalValidGrades = 0;
        let belowApprovalCount = 0;

        for (const g of gradeStatsRes) {
          const validCount = Number(g.validGradesCount || 0);
          const avg = Number(g.avgGrade || 0);
          totalValidGrades += validCount;
          totalGradeWeighted += avg * validCount;
          belowApprovalCount += Number(g.belowApprovalCount || 0);
        }

        const averageProgress =
          totalValidProgress > 0
            ? Math.round(totalProgressWeighted / totalValidProgress)
            : 0;
        const averageGrade =
          totalValidGrades > 0
            ? Math.round(totalGradeWeighted / totalValidGrades)
            : 0;

        const institutions = ['ead', 'eefn', 'raizes', 'uni', 'uniego'];
        const institutionsStats = institutions.map((inst) => {
          const p = progressMap.get(inst);
          const g = gradeMap.get(inst);

          const lastSyncP = p?.lastSync ? new Date(p.lastSync) : null;
          const lastSyncG = g?.lastSync ? new Date(g.lastSync) : null;
          let lastSync: Date | null = null;
          if (lastSyncP && lastSyncG) {
            lastSync = lastSyncP > lastSyncG ? lastSyncP : lastSyncG;
          } else {
            lastSync = lastSyncP || lastSyncG;
          }

          return {
            id: inst,
            name: inst.toUpperCase(),
            totalStudents: Number(p?.totalStudents || 0),
            averageProgress: p?.avgProgress
              ? Math.round(Number(p.avgProgress))
              : 0,
            averageGrade: g?.avgGrade ? Math.round(Number(g.avgGrade)) : 0,
            belowApprovalCount: Number(g?.belowApprovalCount || 0),
            noAccessCount: Number(p?.noAccessCount || 0),
            fase1Below100Students: Number(p?.fase1Below100Students || 0),
            fase1ZeroStudents: Number(p?.fase1ZeroStudents || 0),
            fase2Below88Students: Number(p?.fase2Below88Students || 0),
            fase3Below100Students: Number(p?.fase3Below100Students || 0),
            fase1Below100Count: Number(p?.fase1Below100Count || 0),
            fase1ZeroCount: Number(p?.fase1ZeroCount || 0),
            fase2Below88Count: Number(p?.fase2Below88Count || 0),
            fase3Below100Count: Number(p?.fase3Below100Count || 0),
            lastSync: lastSync ? lastSync.toISOString() : null,
            status: lastSync ? 'success' : 'offline',
          };
        });

        return {
          totalStudents,
          averageProgress,
          averageGrade,
          belowApprovalCount,
          noAccessCount: totalNoAccess,
          fase1Below100Students: totalFase1Below100Students,
          fase1ZeroStudents: totalFase1ZeroStudents,
          fase2Below88Students: totalFase2Below88Students,
          fase3Below100Students: totalFase3Below100Students,
          fase1Below100Count: totalFase1Below100Count,
          fase1ZeroCount: totalFase1ZeroCount,
          fase2Below88Count: totalFase2Below88Count,
          fase3Below100Count: totalFase3Below100Count,
          institutionsStats,
        };
      } catch (error) {
        console.error('Error in getAvaDashboardStats:', error);
        return {
          totalStudents: 0,
          averageProgress: 0,
          averageGrade: 0,
          belowApprovalCount: 0,
          noAccessCount: 0,
          fase1Below100Students: 0,
          fase1ZeroStudents: 0,
          fase2Below88Students: 0,
          fase3Below100Students: 0,
          fase1Below100Count: 0,
          fase1ZeroCount: 0,
          fase2Below88Count: 0,
          fase3Below100Count: 0,
          institutionsStats: ['ead', 'eefn', 'raizes', 'uni', 'uniego'].map(
            (id) => ({
              id,
              name: id === 'raizes' ? 'RAÍZES' : id.toUpperCase(),
              totalStudents: 0,
              averageProgress: 0,
              averageGrade: 0,
              belowApprovalCount: 0,
              noAccessCount: 0,
              fase1Below100Students: 0,
              fase1ZeroStudents: 0,
              fase2Below88Students: 0,
              fase3Below100Students: 0,
              fase1Below100Count: 0,
              fase1ZeroCount: 0,
              fase2Below88Count: 0,
              fase3Below100Count: 0,
              lastSync: null,
              status: 'offline',
            }),
          ),
        };
      }
    };

    if (this.cacheService) {
      return this.cacheService.wrap(
        'ava:dashboard:stats',
        computeDashboardStats,
        120,
      );
    }

    return computeDashboardStats();
  }

  async getCachedDropdownOptions(
    institution: string,
  ): Promise<{ periodos: string[]; cursos: string[]; polos: string[] }> {
    if (this.cacheService) {
      return this.cacheService.wrap(
        `ava:dropdowns:${institution}`,
        async () => {
          const [uniquePeriodos, uniqueCursos, uniquePolos] = await Promise.all(
            [
              this.db
                .selectDistinct({ value: avaConsolidatedReport.periodo })
                .from(avaConsolidatedReport)
                .where(
                  and(
                    eq(avaConsolidatedReport.sourceInstitution, institution),
                    isNotNull(avaConsolidatedReport.periodo),
                    ne(avaConsolidatedReport.periodo, ''),
                  ),
                )
                .orderBy(desc(avaConsolidatedReport.periodo)),
              this.db
                .selectDistinct({ value: avaConsolidatedReport.cursoPerfil })
                .from(avaConsolidatedReport)
                .where(
                  and(
                    eq(avaConsolidatedReport.sourceInstitution, institution),
                    isNotNull(avaConsolidatedReport.cursoPerfil),
                    ne(avaConsolidatedReport.cursoPerfil, ''),
                  ),
                )
                .orderBy(avaConsolidatedReport.cursoPerfil),
              this.db
                .selectDistinct({ value: avaConsolidatedReport.unidadeFisica })
                .from(avaConsolidatedReport)
                .where(
                  and(
                    eq(avaConsolidatedReport.sourceInstitution, institution),
                    isNotNull(avaConsolidatedReport.unidadeFisica),
                    ne(avaConsolidatedReport.unidadeFisica, ''),
                  ),
                )
                .orderBy(avaConsolidatedReport.unidadeFisica),
            ],
          );

          let cursosList = uniqueCursos
            .map((c) => c.value)
            .filter(Boolean) as string[];

          if (cursosList.length === 0) {
            const fallbackCursos = await this.db
              .selectDistinct({ value: avaConsolidatedReport.curso })
              .from(avaConsolidatedReport)
              .where(
                and(
                  eq(avaConsolidatedReport.sourceInstitution, institution),
                  isNotNull(avaConsolidatedReport.curso),
                  ne(avaConsolidatedReport.curso, ''),
                ),
              )
              .orderBy(avaConsolidatedReport.curso);
            cursosList = fallbackCursos
              .map((c) => c.value)
              .filter(Boolean) as string[];
          }

          return {
            periodos: uniquePeriodos
              .map((p) => p.value)
              .filter(Boolean) as string[],
            cursos: cursosList,
            polos: uniquePolos.map((u) => u.value).filter(Boolean) as string[],
          };
        },
        600, // 10 minutos
      );
    }

    const [uniquePeriodos, uniqueCursos, uniquePolos] = await Promise.all([
      this.db
        .selectDistinct({ value: avaConsolidatedReport.periodo })
        .from(avaConsolidatedReport)
        .where(
          and(
            eq(avaConsolidatedReport.sourceInstitution, institution),
            isNotNull(avaConsolidatedReport.periodo),
            ne(avaConsolidatedReport.periodo, ''),
          ),
        )
        .orderBy(desc(avaConsolidatedReport.periodo)),
      this.db
        .selectDistinct({ value: avaConsolidatedReport.cursoPerfil })
        .from(avaConsolidatedReport)
        .where(
          and(
            eq(avaConsolidatedReport.sourceInstitution, institution),
            isNotNull(avaConsolidatedReport.cursoPerfil),
            ne(avaConsolidatedReport.cursoPerfil, ''),
          ),
        )
        .orderBy(avaConsolidatedReport.cursoPerfil),
      this.db
        .selectDistinct({ value: avaConsolidatedReport.unidadeFisica })
        .from(avaConsolidatedReport)
        .where(
          and(
            eq(avaConsolidatedReport.sourceInstitution, institution),
            isNotNull(avaConsolidatedReport.unidadeFisica),
            ne(avaConsolidatedReport.unidadeFisica, ''),
          ),
        )
        .orderBy(avaConsolidatedReport.unidadeFisica),
    ]);

    let cursosList = uniqueCursos
      .map((c) => c.value)
      .filter(Boolean) as string[];

    if (cursosList.length === 0) {
      const fallbackCursos = await this.db
        .selectDistinct({ value: avaConsolidatedReport.curso })
        .from(avaConsolidatedReport)
        .where(
          and(
            eq(avaConsolidatedReport.sourceInstitution, institution),
            isNotNull(avaConsolidatedReport.curso),
            ne(avaConsolidatedReport.curso, ''),
          ),
        )
        .orderBy(avaConsolidatedReport.curso);
      cursosList = fallbackCursos
        .map((c) => c.value)
        .filter(Boolean) as string[];
    }

    return {
      periodos: uniquePeriodos.map((p) => p.value).filter(Boolean) as string[],
      cursos: cursosList,
      polos: uniquePolos.map((u) => u.value).filter(Boolean) as string[],
    };
  }
}
