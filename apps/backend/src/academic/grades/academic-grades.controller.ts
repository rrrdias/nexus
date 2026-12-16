import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Optional,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { RequireAdmin, RequireModule } from '../../auth/rbac.decorators';
import { JobsService } from '../../jobs/jobs.service';
import { AvaSyncService } from '../../ava-sync/ava-sync.service';
import { AcademicGradesMirrorService } from './academic-grades-mirror.service';
import { AcademicGradesSearchService } from './academic-grades-search.service';
import { GradesQueryDto, TurmaStudentsQueryDto } from './dto/grades-query.dto';
import {
  SyncAvaCorrelateDto,
  SyncGradesMirrorDto,
} from './dto/sync-grades-mirror.dto';
import { ExportGradesDto } from './dto/export-grades.dto';

@RequireModule('academic')
@Controller('api/academic/grades')
export class AcademicGradesController {
  constructor(
    private readonly mirrorService: AcademicGradesMirrorService,
    private readonly searchService: AcademicGradesSearchService,
    @Optional() private readonly jobsService?: JobsService,
    @Optional() private readonly avaSyncService?: AvaSyncService,
  ) {}

  @Get('turmas')
  async listOnlineTurmas(@Query() query: GradesQueryDto) {
    return this.searchService.listOnlineTurmas(query);
  }

  @Get('export')
  async exportGrades(@Query() query: ExportGradesDto) {
    const data = await this.searchService.exportGradesData(query);
    return {
      success: true,
      total: data.length,
      data,
    };
  }

  @Get('turmas/:turmaId')
  async getTurmaDetails(@Param('turmaId') turmaId: string) {
    if (!turmaId?.trim()) {
      throw new BadRequestException('Identificador da turma é obrigatório.');
    }
    return this.searchService.getTurmaDetails(turmaId.trim());
  }

  @Get('turmas/:turmaId/alunos')
  async getTurmaStudents(
    @Param('turmaId') turmaId: string,
    @Query() query: TurmaStudentsQueryDto,
  ) {
    if (!turmaId?.trim()) {
      throw new BadRequestException('Identificador da turma é obrigatório.');
    }
    return this.searchService.getTurmaGradesWithStudents(turmaId.trim(), query);
  }

  @Get('alunos/:matricula/notas')
  async getStudentGrades(
    @Param('matricula') matricula: string,
    @Query('periodo') periodo?: string,
  ) {
    if (!matricula?.trim()) {
      throw new BadRequestException('Matrícula do aluno é obrigatória.');
    }
    const data = await this.searchService.getStudentGradesHistory(
      matricula.trim(),
      periodo,
    );
    return {
      success: true,
      matricula: matricula.trim(),
      data,
    };
  }

  @RequireAdmin()
  @Post('sync-mirror')
  async syncMirror(@Body() dto: SyncGradesMirrorDto = {}) {
    const cleanInstituicao = dto.instituicao?.trim() || undefined;
    if (dto.async && this.jobsService) {
      const { jobId, queue } =
        await this.jobsService.addAcademicGradesMirrorJob({
          periodo: dto.periodo,
          correlateAfter: dto.correlateAfter,
          ...(cleanInstituicao ? { instituicao: cleanInstituicao } : {}),
        });
      return {
        status: 'queued',
        queued: true,
        jobId,
        queue,
        message:
          'Job de espelhamento de turmas 100% online enfileirado com sucesso.',
      };
    }

    const mirror = cleanInstituicao
      ? await this.mirrorService.syncMirror100Online(
          dto.periodo,
          undefined,
          cleanInstituicao,
        )
      : await this.mirrorService.syncMirror100Online(dto.periodo);
    if (dto.correlateAfter !== false && this.avaSyncService) {
      await this.avaSyncService.syncGradesForAcademicUnit(cleanInstituicao);
    }
    const correlation =
      dto.correlateAfter === false
        ? null
        : cleanInstituicao
          ? await this.searchService.correlateAllOnlineTurmas(
              dto.periodo,
              undefined,
              cleanInstituicao,
            )
          : await this.searchService.correlateAllOnlineTurmas(dto.periodo);

    return {
      status: 'completed',
      queued: false,
      mirror,
      correlation,
    };
  }

  @RequireAdmin()
  @Post('sync-ava-correlate')
  async syncAvaCorrelate(@Body() dto: SyncAvaCorrelateDto = {}) {
    const cleanInstituicao = dto.instituicao?.trim() || undefined;
    if (dto.async && this.jobsService) {
      const { jobId, queue } =
        await this.jobsService.addAcademicGradesCorrelateJob({
          periodo: dto.periodo,
          turmaId: dto.turmaId,
          ...(cleanInstituicao ? { instituicao: cleanInstituicao } : {}),
        });
      return {
        status: 'queued',
        queued: true,
        jobId,
        queue,
        message:
          'Job de correlação de notas com o AVA enfileirado com sucesso.',
      };
    }

    if (dto.turmaId?.trim()) {
      if (this.avaSyncService) {
        let targetUnit = cleanInstituicao;
        if (!targetUnit) {
          try {
            const details = await this.searchService.getTurmaDetails(
              dto.turmaId.trim(),
            );
            targetUnit =
              details?.sourceInstitution ||
              details?.cursoInstituicao ||
              undefined;
          } catch {
            // mantém undefined como fallback
          }
        }
        await this.avaSyncService.syncGradesForAcademicUnit(targetUnit);
      }
      const result = await this.searchService.correlateGradesForTurma(
        dto.turmaId.trim(),
      );
      return {
        status: 'completed',
        queued: false,
        ...result,
      };
    }

    if (this.avaSyncService) {
      await this.avaSyncService.syncGradesForAcademicUnit(cleanInstituicao);
    }
    const result = cleanInstituicao
      ? await this.searchService.correlateAllOnlineTurmas(
          dto.periodo,
          undefined,
          cleanInstituicao,
        )
      : await this.searchService.correlateAllOnlineTurmas(dto.periodo);
    return {
      status: 'completed',
      queued: false,
      ...result,
    };
  }
}
