import {
  Injectable,
  Inject,
  Optional,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DB_CONNECTION } from '../db/db.provider';
import { sql } from 'drizzle-orm';
import { avaProgressReport, avaGradesReport } from '../db/schema';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { CacheService } from '../cache/cache.service';
import {
  extractMoodleDeferredReportId,
  getAvaMoodleSyncTasks,
} from './moodle-sync-config';

async function processInChunks<T>(
  label: string,
  items: T[],
  chunkSize: number,
  processor: (chunk: T[]) => Promise<void>,
  onChunkProgress?: (
    chunkNum: number,
    totalChunks: number,
    processedItems: number,
    totalItems: number,
  ) => Promise<void> | void,
) {
  const totalChunks = Math.ceil(items.length / chunkSize);
  console.log(
    `[SYNC] ${label}: total de ${items.length} registros para processar em ${totalChunks} lotes...`,
  );
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const chunkNum = Math.floor(i / chunkSize) + 1;
    const processedItems = Math.min(i + chunkSize, items.length);
    if (chunkNum === 1 || chunkNum % 10 === 0 || chunkNum === totalChunks) {
      console.log(
        `[SYNC] ${label}: gravando lote ${chunkNum}/${totalChunks} (${processedItems}/${items.length} registros)...`,
      );
    }
    await processor(chunk);
    if (onChunkProgress) {
      await onChunkProgress(
        chunkNum,
        totalChunks,
        processedItems,
        items.length,
      );
    }
  }
}

@Injectable()
export class AvaSyncService implements OnModuleInit {
  private readonly logger = new Logger(AvaSyncService.name);
  private isAutoSyncRunning = false;
  private readonly activeSyncs = new Set<string>();
  private readonly lastAttTriggerMap = new Map<string, number>();
  private static readonly ATT_COOLDOWN_MS = 2 * 60 * 60 * 1000; // 2 horas de proteção contra disparo concorrente de SQL Adiado
  private static readonly ATT_COOLDOWN_SECONDS = 2 * 60 * 60;

  constructor(
    @Inject(DB_CONNECTION) private readonly db: PostgresJsDatabase<any>,
    @Optional() private readonly cacheService?: CacheService,
  ) {}

  @Cron(process.env.AVA_SYNC_CRON || '0 0 */2 * * *')
  async handleScheduledAvaSync() {
    const isCronEnabled =
      process.env.ENABLE_AVA_SYNC_CRON === 'true' ||
      (process.env.NODE_ENV === 'production' &&
        process.env.ENABLE_AVA_SYNC_CRON !== 'false');

    if (!isCronEnabled) {
      this.logger.debug(
        '[AUTO-SYNC] Cron automático desativado fora de produção (defina ENABLE_AVA_SYNC_CRON=true para habilitar).',
      );
      return;
    }

    if (this.isAutoSyncRunning) {
      this.logger.warn(
        '[AUTO-SYNC] Ciclo automático de sincronização AVA já está em execução. Ignorando disparo sobreposto.',
      );
      return;
    }

    if (this.cacheService) {
      const acquired = await this.cacheService.acquireLock(
        'lock:cron:ava-sync',
        3300,
      );
      if (!acquired) {
        this.logger.warn(
          '[AUTO-SYNC] Lock distribuído ativo em outra réplica. Ignorando disparo sobreposto.',
        );
        return;
      }
    }

    this.isAutoSyncRunning = true;
    const startTime = Date.now();
    this.logger.log(
      '[AUTO-SYNC] Iniciando sincronização automática em background do AVA (ciclo de 2h)...',
    );

    const tasks = getAvaMoodleSyncTasks();

    try {
      for (const task of tasks) {
        if (!task.get) continue;
        try {
          if (task.type === 'progress') {
            await this.syncProgress(task.name, task.get, task.att);
          } else {
            await this.syncGrades(task.name, task.get, task.att);
          }
        } catch (err: any) {
          this.logger.error(
            `[AUTO-SYNC] Erro na tarefa ${task.name}_${task.type}: ${err.message}`,
          );
        }
      }
      this.logger.log(
        `[AUTO-SYNC] Ciclo automático concluído em ${Math.round((Date.now() - startTime) / 1000)}s.`,
      );
    } finally {
      this.isAutoSyncRunning = false;
      await this.cacheService?.releaseLock('lock:cron:ava-sync');
    }
  }

  async onModuleInit() {
    try {
      await this.db.execute(sql`
        CREATE EXTENSION IF NOT EXISTS pg_trgm;

        ALTER TABLE ava_grades_report ADD COLUMN IF NOT EXISTS lista_fase1 text;
        ALTER TABLE ava_grades_report ADD COLUMN IF NOT EXISTS lista_fase2 text;
        ALTER TABLE ava_grades_report ADD COLUMN IF NOT EXISTS lista_fase3 text;
        ALTER TABLE ava_grades_report ADD COLUMN IF NOT EXISTS lista_notas text;
        ALTER TABLE ava_progress_report ADD COLUMN IF NOT EXISTS subcategoria text;

        CREATE UNIQUE INDEX IF NOT EXISTS unq_ava_grades ON ava_grades_report ("sourceInstitution", user_id, course_id);
        CREATE UNIQUE INDEX IF NOT EXISTS unq_ava_progress ON ava_progress_report ("sourceInstitution", aluno_id, curso);
        CREATE INDEX IF NOT EXISTS idx_ava_grades_join_user ON ava_grades_report ("sourceInstitution", user_id, course_fullname);
        CREATE INDEX IF NOT EXISTS idx_ava_grades_join_ident ON ava_grades_report ("sourceInstitution", user_identification, course_fullname);
        CREATE INDEX IF NOT EXISTS idx_ava_grades_join_user_short ON ava_grades_report ("sourceInstitution", user_id, course_shortname);
        CREATE INDEX IF NOT EXISTS idx_ava_grades_join_ident_short ON ava_grades_report ("sourceInstitution", user_identification, course_shortname);
        CREATE INDEX IF NOT EXISTS idx_ava_progress_join_aluno ON ava_progress_report ("sourceInstitution", aluno_id, curso);
        CREATE INDEX IF NOT EXISTS idx_ava_progress_join_mat ON ava_progress_report ("sourceInstitution", matricula, curso);
        CREATE INDEX IF NOT EXISTS idx_ava_grades_norm_fullname ON ava_grades_report ("sourceInstitution", user_id, (regexp_replace(course_fullname, '[^a-zA-Z0-9]', '', 'g')));
        CREATE INDEX IF NOT EXISTS idx_ava_grades_norm_ident_fullname ON ava_grades_report ("sourceInstitution", user_identification, (regexp_replace(course_fullname, '[^a-zA-Z0-9]', '', 'g')));
        CREATE INDEX IF NOT EXISTS idx_ava_grades_norm_shortname ON ava_grades_report ("sourceInstitution", user_id, (regexp_replace(course_shortname, '[^a-zA-Z0-9]', '', 'g')));
        CREATE INDEX IF NOT EXISTS idx_ava_progress_norm_curso ON ava_progress_report ("sourceInstitution", aluno_id, (regexp_replace(curso, '[^a-zA-Z0-9]', '', 'g')));

        CREATE TABLE IF NOT EXISTS ava_consolidated_report (
          "id" text PRIMARY KEY DEFAULT gen_random_uuid(),
          "sourceInstitution" text NOT NULL,
          "aluno_id" text,
          "matricula" text,
          "usuario" text,
          "aluno" text,
          "email" text,
          "user_phone1" text,
          "periodo" text,
          "subcategoria" text,
          "curso" text,
          "curso_perfil" text,
          "periodo_perfil" text,
          "unidade_fisica" text,
          "enrolment_status" text,
          "lastaccess" text,
          "dias_sem_acesso" text,
          "progresso_fase1" text,
          "progresso_fase2" text,
          "progresso_fase3" text,
          "progresso_total" text,
          "progresso_lista_fase1" text,
          "progresso_lista_fase2" text,
          "progresso_lista_fase3" text,
          "grade_id" text,
          "nota_fase1" text,
          "nota_fase2" text,
          "nota_fase3" text,
          "media_final" text,
          "notas_lista_fase1" text,
          "notas_lista_fase2" text,
          "notas_lista_fase3" text,
          "lista_notas" text,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );

        ALTER TABLE ava_consolidated_report ADD COLUMN IF NOT EXISTS subcategoria text;

        CREATE UNIQUE INDEX IF NOT EXISTS unq_ava_consolidated ON ava_consolidated_report ("sourceInstitution", aluno_id, curso);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_inst_period ON ava_consolidated_report ("sourceInstitution", periodo);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_filters ON ava_consolidated_report ("sourceInstitution", periodo, curso_perfil, periodo_perfil, unidade_fisica);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_status ON ava_consolidated_report ("sourceInstitution", enrolment_status);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_aluno_trgm ON ava_consolidated_report USING gin (aluno gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_curso_trgm ON ava_consolidated_report USING gin (curso gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_ava_consolidated_matricula_trgm ON ava_consolidated_report USING gin (matricula gin_trgm_ops);
      `);
      console.log(
        '[AvaSyncService] Colunas, unique constraints e índices de performance validados no PostgreSQL.',
      );

      // População inicial automática caso o snapshot esteja vazio
      const countRes: any = await this.db.execute(
        sql`SELECT count(*) as total FROM ava_consolidated_report;`,
      );
      if (Number(countRes[0]?.total || 0) === 0) {
        console.log(
          '[AvaSyncService] Snapshot consolidado vazio. Executando população inicial automática...',
        );
        await this.refreshConsolidatedSnapshot();
      }
    } catch (err: any) {
      console.error(
        '[AvaSyncService] Erro ao validar schema e índices no PostgreSQL:',
        err.message,
      );
    }
  }

  async refreshConsolidatedSnapshot(institution?: string) {
    console.log(
      `[AvaSyncService] Atualizando snapshot consolidado${institution ? ` (${institution})` : ''}...`,
    );
    const t0 = Date.now();
    try {
      const instFilter = institution
        ? sql`AND p."sourceInstitution" = ${institution}`
        : sql``;

      await this.db.execute(sql`
        INSERT INTO ava_consolidated_report (
          "id",
          "sourceInstitution",
          "aluno_id",
          "matricula",
          "usuario",
          "aluno",
          "email",
          "user_phone1",
          "periodo",
          "subcategoria",
          "curso",
          "curso_perfil",
          "periodo_perfil",
          "unidade_fisica",
          "enrolment_status",
          "lastaccess",
          "dias_sem_acesso",
          "progresso_fase1",
          "progresso_fase2",
          "progresso_fase3",
          "progresso_total",
          "progresso_lista_fase1",
          "progresso_lista_fase2",
          "progresso_lista_fase3",
          "grade_id",
          "nota_fase1",
          "nota_fase2",
          "nota_fase3",
          "media_final",
          "notas_lista_fase1",
          "notas_lista_fase2",
          "notas_lista_fase3",
          "lista_notas",
          "updatedAt"
        )
        SELECT DISTINCT ON (p."sourceInstitution", p.aluno_id, p.curso)
          gen_random_uuid(),
          p."sourceInstitution",
          p.aluno_id,
          p.matricula,
          p.usuario,
          p.aluno,
          g.user_email,
          p.user_phone1,
          p.periodo,
          p.subcategoria,
          p.curso,
          p.curso_perfil,
          p.periodo_perfil,
          p.unidade_fisica,
          COALESCE(NULLIF(p.enrolment_status, ''), NULLIF(g.enrolment_status, ''), 'Ativo'),
          p.lastaccess,
          p.dias_sem_acesso,
          p.fase1,
          p.fase2,
          p.fase3,
          p.progresso_total,
          p.lista_fase1,
          p.lista_fase2,
          p.lista_fase3,
          g.id,
          g.fase1,
          g.fase2,
          g.fase3,
          g.media,
          g.lista_fase1,
          g.lista_fase2,
          g.lista_fase3,
          g.lista_notas,
          now()
        FROM ava_progress_report p
        LEFT JOIN ava_grades_report g
          ON p."sourceInstitution" = g."sourceInstitution"
         AND (p.aluno_id = g.user_id OR p.matricula = g.user_identification)
         AND (
           p.curso = g.course_fullname 
           OR p.curso = g.course_shortname
           OR regexp_replace(p.curso, '[^a-zA-Z0-9]', '', 'g') = regexp_replace(g.course_fullname, '[^a-zA-Z0-9]', '', 'g')
           OR regexp_replace(p.curso, '[^a-zA-Z0-9]', '', 'g') = regexp_replace(g.course_shortname, '[^a-zA-Z0-9]', '', 'g')
         )
        WHERE 1=1 ${instFilter}
        ORDER BY
          p."sourceInstitution",
          p.aluno_id,
          p.curso,
          CASE WHEN p.curso = g.course_fullname OR p.curso = g.course_shortname THEN 0 ELSE 1 END,
          g."updatedAt" DESC NULLS LAST
        ON CONFLICT ("sourceInstitution", aluno_id, curso) DO UPDATE SET
          "matricula" = EXCLUDED."matricula",
          "usuario" = EXCLUDED."usuario",
          "aluno" = EXCLUDED."aluno",
          "email" = EXCLUDED."email",
          "user_phone1" = EXCLUDED."user_phone1",
          "periodo" = EXCLUDED."periodo",
          "subcategoria" = EXCLUDED."subcategoria",
          "curso_perfil" = EXCLUDED."curso_perfil",
          "periodo_perfil" = EXCLUDED."periodo_perfil",
          "unidade_fisica" = EXCLUDED."unidade_fisica",
          "enrolment_status" = EXCLUDED."enrolment_status",
          "lastaccess" = EXCLUDED."lastaccess",
          "dias_sem_acesso" = EXCLUDED."dias_sem_acesso",
          "progresso_fase1" = EXCLUDED."progresso_fase1",
          "progresso_fase2" = EXCLUDED."progresso_fase2",
          "progresso_fase3" = EXCLUDED."progresso_fase3",
          "progresso_total" = EXCLUDED."progresso_total",
          "progresso_lista_fase1" = EXCLUDED."progresso_lista_fase1",
          "progresso_lista_fase2" = EXCLUDED."progresso_lista_fase2",
          "progresso_lista_fase3" = EXCLUDED."progresso_lista_fase3",
          "grade_id" = EXCLUDED."grade_id",
          "nota_fase1" = EXCLUDED."nota_fase1",
          "nota_fase2" = EXCLUDED."nota_fase2",
          "nota_fase3" = EXCLUDED."nota_fase3",
          "media_final" = EXCLUDED."media_final",
          "notas_lista_fase1" = EXCLUDED."notas_lista_fase1",
          "notas_lista_fase2" = EXCLUDED."notas_lista_fase2",
          "notas_lista_fase3" = EXCLUDED."notas_lista_fase3",
          "lista_notas" = EXCLUDED."lista_notas",
          "updatedAt" = now();
      `);

      console.log(
        `[AvaSyncService] Snapshot consolidado atualizado com sucesso em ${Date.now() - t0}ms.`,
      );

      if (institution && typeof this.db?.execute === 'function') {
        try {
          await this.db.execute(sql`
            UPDATE tutoria_engajamento_aluno e
            SET enrolment_status = COALESCE(
              (
                SELECT p.enrolment_status
                FROM ava_progress_report p
                WHERE p."sourceInstitution" = e."sourceInstitution"
                  AND p.aluno_id = e.aluno_id
                  AND regexp_replace(p.curso, '[^a-zA-Z0-9]', '', 'g') = regexp_replace(e.disciplina_nome, '[^a-zA-Z0-9]', '', 'g')
                ORDER BY p."updatedAt" DESC
                LIMIT 1
              ),
              (
                SELECT g.enrolment_status
                FROM ava_grades_report g
                WHERE g."sourceInstitution" = e."sourceInstitution"
                  AND g.user_id = e.aluno_id
                  AND g.course_id = e.disciplina_id
                ORDER BY g."updatedAt" DESC
                LIMIT 1
              ),
              'Ativo'
            )
            WHERE e."sourceInstitution" = ${institution};
          `);
        } catch {
          // Ignora silenciosamente se a coluna/tabela da tutoria ainda não existir no ambiente
        }
      }

      if (this.cacheService) {
        await Promise.all([
          this.cacheService.delByPattern('ava:dropdowns:*'),
          this.cacheService.delByPattern('ava:consolidated:stats:*'),
          this.cacheService.del('ava:dashboard:stats'),
        ]);
      }
    } catch (err: any) {
      console.error(
        '[AvaSyncService] Erro ao atualizar snapshot consolidado:',
        err.message,
      );
    }
  }

  async triggerMoodleUpdate(
    institution: string,
    attUrl: string | undefined,
    label: string,
  ): Promise<boolean> {
    if (!attUrl) return false;

    const reportId = extractMoodleDeferredReportId(attUrl);
    const key = reportId
      ? `${institution.toLowerCase()}_${label.toLowerCase()}:${reportId}`
      : `${institution.toLowerCase()}_${label.toLowerCase()}`;
    const cacheKey = `moodle:att:cooldown:${key}`;
    const now = Date.now();

    let lastTriggered = this.lastAttTriggerMap.get(key) || 0;
    if (this.cacheService) {
      const cachedTs = await this.cacheService.get<number>(cacheKey);
      if (typeof cachedTs === 'number' && cachedTs > lastTriggered) {
        lastTriggered = cachedTs;
      }
    }

    if (now - lastTriggered < AvaSyncService.ATT_COOLDOWN_MS) {
      const remainingMin = Math.ceil(
        (AvaSyncService.ATT_COOLDOWN_MS - (now - lastTriggered)) / 60000,
      );
      console.log(
        `[MOODLE] SQL Adiado para ${institution} (${label}) já foi disparado recentemente. Aguardando cooldown (${remainingMin} min restantes) para evitar sobrecarga no Moodle.`,
      );
      return true;
    }

    try {
      this.lastAttTriggerMap.set(key, now);
      if (this.cacheService) {
        await this.cacheService.set(
          cacheKey,
          now,
          AvaSyncService.ATT_COOLDOWN_SECONDS,
        );
      }
      console.log(
        `[MOODLE] Disparando comando de atualização de SQL Adiado para ${institution} (${label}): ${attUrl}`,
      );
      const r = await fetch(attUrl, { cache: 'no-store' });
      console.log(
        `[MOODLE] Atualização de SQL Adiado disparada para ${institution} (${label}) - HTTP ${r.status}`,
      );
      return r.ok;
    } catch (e: any) {
      console.error(
        `[MOODLE] Erro ao disparar atualização para ${institution} (${label}):`,
        e.message,
      );
      return false;
    }
  }

  async syncGrades(
    institution: string,
    getUrl: string | undefined,
    attUrl: string | undefined,
    onProgress?: (progress: number, step: string) => Promise<void>,
  ) {
    if (!getUrl)
      return {
        source: `${institution}_grades`,
        status: 'skipped',
        reason: 'URL missing',
      };

    const syncKey = `${institution.toLowerCase()}_grades`;
    if (this.activeSyncs.has(syncKey)) {
      console.log(
        `[SYNC] Sincronização de Notas ${institution} já está em andamento em segundo plano. Ignorando chamada concorrente.`,
      );
      return {
        source: `${institution}_grades`,
        status: 'queued',
        reason:
          'Sincronização de notas já está em andamento em segundo plano no servidor.',
      };
    }

    this.activeSyncs.add(syncKey);
    console.log(`[SYNC] Iniciando Notas ${institution}...`);
    if (onProgress)
      await onProgress(
        5,
        `Buscando relatório de notas (${institution.toUpperCase()}) no Moodle...`,
      );

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);

    try {
      let res;
      try {
        res = await fetch(getUrl, {
          cache: 'no-store',
          signal: controller.signal,
        });
      } catch (fetchError: any) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Notas');
        if (fetchError.name === 'AbortError') {
          return {
            source: `${institution}_grades`,
            status: 'queued',
            reason:
              'Timeout na resposta do Moodle (120s). Disparada solicitação de atualização do SQL Adiado.',
          };
        }
        return {
          source: `${institution}_grades`,
          status: 'queued',
          reason: `Erro de conexão com Moodle: ${fetchError.message}. Disparada solicitação de atualização do SQL Adiado.`,
        };
      } finally {
        clearTimeout(timeoutId);
      }

      if (!res.ok) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Notas');
        if (res.status === 404) {
          return {
            source: `${institution}_grades`,
            status: 'queued',
            reason:
              'Relatório de notas em fila no Moodle (aguardando geração). Disparada a execução do SQL Adiado no Moodle.',
          };
        }
        return {
          source: `${institution}_grades`,
          status: 'queued',
          reason: `Link indisponível no Moodle (HTTP ${res.status}). Disparada atualização do SQL Adiado.`,
        };
      }

      const textContent = await res.text();
      if (!textContent || textContent.trim() === '') {
        await this.triggerMoodleUpdate(institution, attUrl, 'Notas');
        return {
          source: `${institution}_grades`,
          status: 'queued',
          reason:
            'Arquivo de relatório vazio (Moodle gerando). Disparada atualização do SQL Adiado.',
        };
      }

      const cleanText = textContent.trim();
      if (
        cleanText.startsWith('<!DOCTYPE') ||
        cleanText.startsWith('<html') ||
        cleanText.startsWith('<xml')
      ) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Notas');
        return {
          source: `${institution}_grades`,
          status: 'queued',
          reason:
            'Moodle retornou HTML/Processamento. Disparada atualização do SQL Adiado.',
        };
      }

      let data;
      try {
        data = JSON.parse(cleanText);
      } catch (parseError: any) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Notas');
        return {
          source: `${institution}_grades`,
          status: 'skipped',
          reason: `JSON inválido retornado pelo Moodle: ${parseError.message.substring(0, 50)}`,
        };
      }

      if (!Array.isArray(data)) {
        if (
          data &&
          typeof data === 'object' &&
          ('exception' in data || 'error' in data || 'message' in data)
        ) {
          this.triggerMoodleUpdate(institution, attUrl, 'Notas').catch(
            () => {},
          );
          return {
            source: `${institution}_grades`,
            status: 'skipped',
            reason: `Erro no Moodle: ${data.message || data.exception || 'Desconhecido'}`,
          };
        }
        return {
          source: `${institution}_grades`,
          status: 'skipped',
          reason: 'Formato de dados inválido (esperado array)',
        };
      }

      if (onProgress)
        await onProgress(
          15,
          `Processando ${data.length} notas (${institution.toUpperCase()})...`,
        );

      let inserted = 0;
      const updated = 0;
      const syncStartTime = new Date();

      await processInChunks(
        `Notas ${institution}`,
        data,
        250,
        async (chunk) => {
          const validItems = chunk.filter((item) => {
            const userId = String(item.user_id || item.aluno_id || '');
            const courseId = String(item.course_id || '');
            return userId && courseId;
          });

          if (validItems.length === 0) return;

          const inserts = validItems.map((item) => ({
            sourceInstitution: institution,
            courseId: String(item.course_id || item.courseid || ''),
            courseFullname:
              item.course_fullname || item.curso_nome || item.fullname,
            courseShortname:
              item.course_shortname || item.curso_codigo || item.shortname,
            userId: String(item.user_id || item.aluno_id || item.userid || ''),
            userIdentification:
              item.user_identification || item.matricula || item.idnumber,
            userUsername: item.user_username || item.usuario || item.username,
            studentName: item.student_name || item.aluno || item.nome_aluno,
            userEmail: item.user_email || item.email,
            userPhone1: item.user_phone1 || item.telefone,
            userPhone2: item.user_phone2,
            enrolmentStatus:
              item.enrolment_status || item.status_matricula || 'Ativo',
            cursoPerfil:
              item.curso_perfil || item.Curso_Perfil || item.custom_curso,
            periodoPerfil:
              item.periodo_perfil || item.Periodo_Perfil || item.custom_periodo,
            unidadeFisica:
              item.unidade_fisica || item.Unidade_Perfil || item.polo,
            periodo: item.periodo || item.Periodo,
            fase1: String(item.fase1 ?? item.fase_1_nota ?? ''),
            fase2: String(item.fase2 ?? item.fase_2_nota ?? ''),
            fase3: String(item.fase3 ?? item.fase_3_nota ?? ''),
            media: String(
              item.media ?? item.curso_nota_final ?? item.media_final ?? '',
            ),
            customCourse: item.custom_course,
            lastaccess: item.lastaccess,
            listaFase1:
              item.lista_fase1 ||
              item.lista_notas_fase1 ||
              item.fase_1_atividades ||
              null,
            listaFase2:
              item.lista_fase2 ||
              item.lista_notas_fase2 ||
              item.fase_2_atividades ||
              null,
            listaFase3:
              item.lista_fase3 ||
              item.lista_notas_fase3 ||
              item.fase_3_atividades ||
              null,
            listaNotas: item.lista_notas || null,
            updatedAt: new Date(),
          }));

          // Deduplicate locally to prevent "ON CONFLICT DO UPDATE command cannot affect row a second time"
          const uniqueInsertsMap = new Map();
          for (const insert of inserts) {
            const key = `${insert.sourceInstitution}-${insert.userId}-${insert.courseId}`;
            uniqueInsertsMap.set(key, insert);
          }
          const uniqueInserts = Array.from(uniqueInsertsMap.values());

          await this.db
            .insert(avaGradesReport)
            .values(uniqueInserts)
            .onConflictDoUpdate({
              target: [
                avaGradesReport.sourceInstitution,
                avaGradesReport.userId,
                avaGradesReport.courseId,
              ],
              set: {
                courseFullname: sql`EXCLUDED."course_fullname"`,
                courseShortname: sql`EXCLUDED."course_shortname"`,
                userIdentification: sql`EXCLUDED."user_identification"`,
                userUsername: sql`EXCLUDED."user_username"`,
                studentName: sql`EXCLUDED."student_name"`,
                userEmail: sql`EXCLUDED."user_email"`,
                userPhone1: sql`EXCLUDED."user_phone1"`,
                userPhone2: sql`EXCLUDED."user_phone2"`,
                enrolmentStatus: sql`EXCLUDED."enrolment_status"`,
                cursoPerfil: sql`EXCLUDED."curso_perfil"`,
                periodoPerfil: sql`EXCLUDED."periodo_perfil"`,
                unidadeFisica: sql`EXCLUDED."unidade_fisica"`,
                periodo: sql`EXCLUDED."periodo"`,
                fase1: sql`EXCLUDED."fase1"`,
                fase2: sql`EXCLUDED."fase2"`,
                fase3: sql`EXCLUDED."fase3"`,
                media: sql`EXCLUDED."media"`,
                customCourse: sql`EXCLUDED."custom_course"`,
                lastaccess: sql`EXCLUDED."lastaccess"`,
                listaFase1: sql`EXCLUDED."lista_fase1"`,
                listaFase2: sql`EXCLUDED."lista_fase2"`,
                listaFase3: sql`EXCLUDED."lista_fase3"`,
                listaNotas: sql`EXCLUDED."lista_notas"`,
                updatedAt: sql`EXCLUDED."updatedAt"`,
              },
            });

          inserted += inserts.length;
        },
        async (chunkNum, totalChunks, processedItems, totalItems) => {
          if (onProgress) {
            const chunkPct = Math.round(15 + (chunkNum / totalChunks) * 70);
            await onProgress(
              chunkPct,
              `Gravando notas (${institution.toUpperCase()}): lote ${chunkNum}/${totalChunks} (${processedItems}/${totalItems})`,
            );
          }
        },
      );

      console.log(
        `[SYNC] Notas ${institution} concluído: ${inserted} registros salvos no banco.`,
      );

      if (inserted > 0 && typeof this.db.execute === 'function') {
        await this.db.execute(sql`
          WITH active_before AS (
            SELECT COUNT(*)::int AS total
            FROM ava_grades_report
            WHERE "sourceInstitution" = ${institution}
              AND (
                enrolment_status IS NULL
                OR enrolment_status = ''
                OR lower(enrolment_status) LIKE '%ativ%'
                OR lower(enrolment_status) LIKE '%matriculad%'
              )
          )
          UPDATE ava_grades_report
          SET enrolment_status = 'Cancelado'
          WHERE "sourceInstitution" = ${institution}
            AND "updatedAt" < ${syncStartTime.toISOString()}::timestamp
            AND (SELECT total FROM active_before) <= ${inserted * 2}
            AND (
              enrolment_status IS NULL
              OR enrolment_status = ''
              OR lower(enrolment_status) LIKE '%ativ%'
              OR lower(enrolment_status) LIKE '%matriculad%'
            );
        `);
      }

      // Atualizar Snapshot Consolidado automaticamente
      if (onProgress)
        await onProgress(
          88,
          `Atualizando consolidado de ${institution.toUpperCase()}...`,
        );
      await this.refreshConsolidatedSnapshot(institution);

      // Disparar atualização do SQL Adiado para o próximo ciclo
      this.triggerMoodleUpdate(institution, attUrl, 'Notas').catch(() => {});

      if (onProgress)
        await onProgress(
          100,
          `Notas de ${institution.toUpperCase()} sincronizadas com sucesso!`,
        );
      return {
        source: `${institution}_grades`,
        status: 'success',
        inserted,
        updated,
      };
    } catch (error: any) {
      console.error(`Erro sync notas ${institution}:`, error);
      const cleanReason =
        error.message && error.message.length > 150
          ? error.message.substring(0, 150) + '...'
          : error.message || 'Erro ao salvar notas no banco';
      return {
        source: `${institution}_grades`,
        status: 'error',
        reason: cleanReason,
      };
    } finally {
      this.activeSyncs.delete(syncKey);
    }
  }

  /**
   * Sincroniza os relatórios de notas (dfr.json) no Moodle para a unidade
   * selecionada na Integração de Notas (uni, uniego, raizes, florence/eefn),
   * ou para todas as 4 unidades caso nenhuma seja informada.
   */
  async syncGradesForAcademicUnit(
    instituicao?: string,
    onProgress?: (progress: number, step: string) => Promise<void>,
  ): Promise<{ syncedUnits: string[]; results: any[] }> {
    const norm = (instituicao || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    let targetSources: string[];
    if (!norm) {
      targetSources = ['uni', 'uniego', 'raizes', 'eefn'];
    } else if (norm.includes('florence') || norm.includes('eefn')) {
      targetSources = ['eefn'];
    } else if (norm.includes('uniego') || norm.includes('faego')) {
      targetSources = ['uniego'];
    } else if (norm.includes('raizes')) {
      targetSources = ['raizes'];
    } else if (norm === 'uni' || norm.includes('unievang')) {
      targetSources = ['uni'];
    } else {
      targetSources = [norm];
    }

    const tasks = getAvaMoodleSyncTasks().filter(
      (t) =>
        t.type === 'grades' &&
        targetSources.includes(t.name) &&
        Boolean(t.get),
    );

    const results: any[] = [];
    const syncedUnits: string[] = [];

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      try {
        const res = await this.syncGrades(
          task.name,
          task.get,
          task.att,
          onProgress
            ? async (pct, step) => {
                const base = Math.round((i / tasks.length) * 100);
                const span = Math.round(100 / tasks.length);
                const scaled = Math.min(
                  100,
                  base + Math.round((pct / 100) * span),
                );
                await onProgress(scaled, step);
              }
            : undefined,
        );
        results.push(res);
        syncedUnits.push(task.name);
      } catch (err: any) {
        this.logger.warn(
          `[SYNC] Falha ao atualizar notas do Moodle (${task.name}) antes da correlação: ${err?.message || err}`,
        );
        results.push({
          source: `${task.name}_grades`,
          status: 'error',
          reason: err?.message || 'Erro ao buscar notas no Moodle',
        });
      }
    }

    return { syncedUnits, results };
  }

  async syncProgress(
    institution: string,
    getUrl: string | undefined,
    attUrl: string | undefined,
    onProgress?: (progress: number, step: string) => Promise<void>,
  ) {
    if (!getUrl)
      return {
        source: `${institution}_progress`,
        status: 'skipped',
        reason: 'URL missing',
      };

    const syncKey = `${institution.toLowerCase()}_progress`;
    if (this.activeSyncs.has(syncKey)) {
      console.log(
        `[SYNC] Sincronização de Progresso ${institution} já está em andamento em segundo plano. Ignorando chamada concorrente.`,
      );
      return {
        source: `${institution}_progress`,
        status: 'queued',
        reason:
          'Sincronização de progresso já está em andamento em segundo plano no servidor.',
      };
    }

    this.activeSyncs.add(syncKey);
    console.log(`[SYNC] Iniciando Progresso ${institution}...`);
    if (onProgress)
      await onProgress(
        5,
        `Buscando relatório de progresso (${institution.toUpperCase()}) no Moodle...`,
      );

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);

    try {
      let res;
      try {
        res = await fetch(getUrl, {
          cache: 'no-store',
          signal: controller.signal,
        });
      } catch (fetchError: any) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Progresso');
        if (fetchError.name === 'AbortError') {
          return {
            source: `${institution}_progress`,
            status: 'queued',
            reason:
              'Timeout na resposta do Moodle (120s). Disparada solicitação de atualização do SQL Adiado.',
          };
        }
        return {
          source: `${institution}_progress`,
          status: 'queued',
          reason: `Erro de conexão: ${fetchError.message}. Disparada solicitação de atualização do SQL Adiado.`,
        };
      } finally {
        clearTimeout(timeoutId);
      }

      if (!res.ok) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Progresso');
        if (res.status === 404) {
          return {
            source: `${institution}_progress`,
            status: 'queued',
            reason:
              'Relatório de progresso em fila no Moodle (aguardando geração). Disparada a execução do SQL Adiado no Moodle.',
          };
        }
        return {
          source: `${institution}_progress`,
          status: 'queued',
          reason: `Link indisponível no Moodle (HTTP ${res.status}). Disparada atualização do SQL Adiado.`,
        };
      }

      const textContent = await res.text();
      if (!textContent || textContent.trim() === '') {
        await this.triggerMoodleUpdate(institution, attUrl, 'Progresso');
        return {
          source: `${institution}_progress`,
          status: 'queued',
          reason:
            'Arquivo de relatório vazio (Moodle gerando). Disparada atualização do SQL Adiado.',
        };
      }

      const cleanText = textContent.trim();
      if (
        cleanText.startsWith('<!DOCTYPE') ||
        cleanText.startsWith('<html') ||
        cleanText.startsWith('<xml')
      ) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Progresso');
        return {
          source: `${institution}_progress`,
          status: 'queued',
          reason:
            'Moodle retornou HTML/Processamento. Disparada atualização do SQL Adiado.',
        };
      }

      let data;
      try {
        data = JSON.parse(cleanText);
      } catch (parseError: any) {
        await this.triggerMoodleUpdate(institution, attUrl, 'Progresso');
        return {
          source: `${institution}_progress`,
          status: 'skipped',
          reason: `JSON inválido retornado pelo Moodle: ${parseError.message.substring(0, 50)}`,
        };
      }

      if (!Array.isArray(data)) {
        if (
          data &&
          typeof data === 'object' &&
          ('exception' in data || 'error' in data || 'message' in data)
        ) {
          this.triggerMoodleUpdate(institution, attUrl, 'Progresso').catch(
            () => {},
          );
          return {
            source: `${institution}_progress`,
            status: 'skipped',
            reason: `Erro no Moodle: ${data.message || data.exception || 'Desconhecido'}`,
          };
        }
        return {
          source: `${institution}_progress`,
          status: 'skipped',
          reason: 'Formato de dados inválido (esperado array)',
        };
      }

      if (onProgress)
        await onProgress(
          15,
          `Processando ${data.length} registros de progresso (${institution.toUpperCase()})...`,
        );

      let inserted = 0;
      const updated = 0;
      const syncStartTime = new Date();

      await processInChunks(
        `Progresso ${institution}`,
        data,
        250,
        async (chunk) => {
          const validItems = chunk.filter((item) => {
            const matricula = String(item.matricula || '');
            const curso = String(item.curso || '');
            return matricula && curso;
          });

          if (validItems.length === 0) return;

          const inserts = validItems.map((item) => {
            const studentIdentifier = String(
              item.aluno_id || item.matricula || item.usuario || '',
            ).trim();
            return {
              sourceInstitution: institution,
              alunoId: studentIdentifier,
              usuario: item.usuario,
              aluno: item.aluno,
              matricula: String(item.matricula || ''),
              userPhone1: item.user_phone1 || null,
              periodo: item.periodo || item.Periodo,
              subcategoria:
                item.subcategoria ||
                item.Subcategoria ||
                item.categoria ||
                null,
              enrolmentStatus:
                item.enrolment_status || item.status_matricula || 'Ativo',
              lastaccess: item.lastaccess,
              curso: String(item.curso || item.Curso || ''),
              fase1: String(item.fase1 || ''),
              fase2: String(item.fase2 || ''),
              fase3: String(item.fase3 || ''),
              cursoPerfil: item.curso_perfil,
              periodoPerfil: item.periodo_perfil,
              unidadeFisica: item.unidade_fisica,
              progressoTotal: String(item.progresso_total || item.media || ''),
              listaFase1: item.lista_fase1,
              listaFase2: item.lista_fase2,
              listaFase3: item.lista_fase3,
              diasSemAcesso: String(item.dias_sem_acesso || ''),
              updatedAt: new Date(),
            };
          });

          // Deduplicate locally to prevent "ON CONFLICT DO UPDATE command cannot affect row a second time"
          const uniqueInsertsMap = new Map();
          for (const insert of inserts) {
            const studentKey =
              insert.alunoId || insert.matricula || insert.usuario;
            const key = `${insert.sourceInstitution}-${studentKey}-${insert.curso}`;
            uniqueInsertsMap.set(key, insert);
          }
          const uniqueInserts = Array.from(uniqueInsertsMap.values());

          await this.db
            .insert(avaProgressReport)
            .values(uniqueInserts)
            .onConflictDoUpdate({
              target: [
                avaProgressReport.sourceInstitution,
                avaProgressReport.alunoId,
                avaProgressReport.curso,
              ],
              set: {
                usuario: sql`EXCLUDED."usuario"`,
                aluno: sql`EXCLUDED."aluno"`,
                matricula: sql`EXCLUDED."matricula"`,
                userPhone1: sql`EXCLUDED."user_phone1"`,
                periodo: sql`EXCLUDED."periodo"`,
                subcategoria: sql`EXCLUDED."subcategoria"`,
                enrolmentStatus: sql`EXCLUDED."enrolment_status"`,
                lastaccess: sql`EXCLUDED."lastaccess"`,
                fase1: sql`EXCLUDED."fase1"`,
                fase2: sql`EXCLUDED."fase2"`,
                fase3: sql`EXCLUDED."fase3"`,
                cursoPerfil: sql`EXCLUDED."curso_perfil"`,
                periodoPerfil: sql`EXCLUDED."periodo_perfil"`,
                unidadeFisica: sql`EXCLUDED."unidade_fisica"`,
                progressoTotal: sql`EXCLUDED."progresso_total"`,
                listaFase1: sql`EXCLUDED."lista_fase1"`,
                listaFase2: sql`EXCLUDED."lista_fase2"`,
                listaFase3: sql`EXCLUDED."lista_fase3"`,
                diasSemAcesso: sql`EXCLUDED."dias_sem_acesso"`,
                updatedAt: sql`EXCLUDED."updatedAt"`,
              },
            });

          inserted += inserts.length;
        },
        async (chunkNum, totalChunks, processedItems, totalItems) => {
          if (onProgress) {
            const chunkPct = Math.round(15 + (chunkNum / totalChunks) * 70);
            await onProgress(
              chunkPct,
              `Gravando progresso (${institution.toUpperCase()}): lote ${chunkNum}/${totalChunks} (${processedItems}/${totalItems})`,
            );
          }
        },
      );

      console.log(
        `[SYNC] Progresso ${institution} concluído: ${inserted} registros salvos no banco.`,
      );

      if (inserted > 0 && typeof this.db.execute === 'function') {
        await this.db.execute(sql`
          WITH active_before AS (
            SELECT COUNT(*)::int AS total
            FROM ava_progress_report
            WHERE "sourceInstitution" = ${institution}
              AND (
                enrolment_status IS NULL
                OR enrolment_status = ''
                OR lower(enrolment_status) LIKE '%ativ%'
                OR lower(enrolment_status) LIKE '%matriculad%'
              )
          )
          UPDATE ava_progress_report
          SET enrolment_status = 'Cancelado'
          WHERE "sourceInstitution" = ${institution}
            AND "updatedAt" < ${syncStartTime.toISOString()}::timestamp
            AND (SELECT total FROM active_before) <= ${inserted * 2}
            AND (
              enrolment_status IS NULL
              OR enrolment_status = ''
              OR lower(enrolment_status) LIKE '%ativ%'
              OR lower(enrolment_status) LIKE '%matriculad%'
            );
        `);
      }

      // Atualizar Snapshot Consolidado automaticamente
      if (onProgress)
        await onProgress(
          88,
          `Atualizando consolidado de ${institution.toUpperCase()}...`,
        );
      await this.refreshConsolidatedSnapshot(institution);

      // Disparar atualização do SQL Adiado para o próximo ciclo
      this.triggerMoodleUpdate(institution, attUrl, 'Progresso').catch(
        () => {},
      );

      if (onProgress)
        await onProgress(
          100,
          `Progresso de ${institution.toUpperCase()} sincronizado com sucesso!`,
        );
      return {
        source: `${institution}_progress`,
        status: 'success',
        inserted,
        updated,
      };
    } catch (error: any) {
      console.error(`Erro sync progresso ${institution}:`, error);
      const cleanReason =
        error.message && error.message.length > 150
          ? error.message.substring(0, 150) + '...'
          : error.message || 'Erro ao salvar progresso no banco';
      return {
        source: `${institution}_progress`,
        status: 'error',
        reason: cleanReason,
      };
    } finally {
      this.activeSyncs.delete(syncKey);
    }
  }
}
