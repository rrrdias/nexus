import { Controller, Get, Query, Req, Res, HttpStatus } from '@nestjs/common';
import { AvaSyncService } from './ava-sync.service';
import { getAvaMoodleSyncTasks } from './moodle-sync-config';
import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../auth/public.decorator';

@Public()
@Controller('api/ava-sync')
export class AvaSyncController {
  constructor(private readonly avaSyncService: AvaSyncService) {}

  @Get()
  async handleSync(
    @Query('institution') institutionQuery: string,
    @Query('type') typeQuery: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const institution = institutionQuery?.toLowerCase();
    const type = typeQuery?.toLowerCase();

    const authHeader = request.headers['authorization'];
    const secret = process.env.CRON_SECRET;

    if (!secret) {
      return response
        .status(HttpStatus.SERVICE_UNAVAILABLE)
        .json({ error: 'CRON_SECRET is not configured' });
    }

    if (!this.isAuthorized(authHeader, secret)) {
      return response
        .status(HttpStatus.UNAUTHORIZED)
        .json({ error: 'Unauthorized' });
    }

    try {
      const results: any[] = [];
      const allTasks = getAvaMoodleSyncTasks();

      let tasksToProcess = allTasks;
      if (institution)
        tasksToProcess = tasksToProcess.filter((t) => t.name === institution);
      if (type) tasksToProcess = tasksToProcess.filter((t) => t.type === type);

      if (tasksToProcess.length === 0) {
        return response.status(HttpStatus.NOT_FOUND).json({
          success: false,
          error: 'Nenhuma tarefa de sincronização encontrada.',
        });
      }

      for (const task of tasksToProcess) {
        const res =
          task.type === 'grades'
            ? await this.avaSyncService.syncGrades(
                task.name,
                task.get,
                task.att,
              )
            : await this.avaSyncService.syncProgress(
                task.name,
                task.get,
                task.att,
              );
        results.push(res);
      }

      return response.status(HttpStatus.OK).json({ success: true, results });
    } catch (error: any) {
      console.error('Erro no sync global do Moodle:', error);
      return response
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json({ success: false, error: error.message });
    }
  }

  private isAuthorized(
    authHeader: string | undefined,
    secret: string,
  ): boolean {
    const expected = `Bearer ${secret}`;
    if (!authHeader) return false;

    const actualBuffer = Buffer.from(authHeader);
    const expectedBuffer = Buffer.from(expected);

    if (actualBuffer.length !== expectedBuffer.length) return false;
    return timingSafeEqual(actualBuffer, expectedBuffer);
  }
}
