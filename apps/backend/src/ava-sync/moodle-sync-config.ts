export const EAD_GRADES_ACTIVE_REPORT_ID = '65';
export const EAD_GRADES_LEGACY_REPORT_IDS = ['53'] as const;

export const EAD_PROGRESS_ACTIVE_REPORT_ID = '66';
export const EAD_PROGRESS_LEGACY_REPORT_IDS = ['48'] as const;

export interface AvaMoodleSyncTask {
  name: string;
  type: 'grades' | 'progress';
  get: string | undefined;
  att: string | undefined;
}

function replaceReportIdInUrl(
  url: string | undefined,
  targetId: string,
  legacyIds?: readonly string[],
): string | undefined {
  if (!url) return url;

  let updated = url;
  if (legacyIds && legacyIds.length > 0) {
    const legacyPattern = legacyIds.join('|');
    updated = updated.replace(
      new RegExp(
        `(\\/def_report_json\\/)(?:${legacyPattern})(\\/dfr\\.json)`,
        'i',
      ),
      `$1${targetId}$2`,
    );
    updated = updated.replace(
      new RegExp(`([?&]id=)(?:${legacyPattern})\\b`, 'i'),
      `$1${targetId}`,
    );
    return updated;
  }

  updated = updated.replace(
    /(\/def_report_json\/)\d+(\/dfr\.json)/i,
    `$1${targetId}$2`,
  );
  updated = updated.replace(/([?&]id=)\d+\b/i, `$1${targetId}`);
  return updated;
}

function resolveMoodleEadUrls(
  rawGet: string | undefined,
  rawAtt: string | undefined,
  rawExplicitId: string | undefined,
  activeId: string,
  legacyIds: readonly string[],
): { get: string | undefined; att: string | undefined } {
  const explicitId = rawExplicitId?.trim();

  if (explicitId && /^\d+$/.test(explicitId)) {
    return {
      get: replaceReportIdInUrl(rawGet, explicitId),
      att: replaceReportIdInUrl(rawAtt, explicitId),
    };
  }

  return {
    get: replaceReportIdInUrl(rawGet, activeId, legacyIds),
    att: replaceReportIdInUrl(rawAtt, activeId, legacyIds),
  };
}

/**
 * Resolve as URLs de Notas EaD preservando os tokens configurados no ambiente
 * e migrando automaticamente referências legadas (ID 53 -> ID 65) quando não
 * houver sobrescrita explícita via MOODLE_EAD_GRADES_REPORT_ID.
 */
export function resolveMoodleEadGradesUrls(
  env: NodeJS.ProcessEnv = process.env,
): { get: string | undefined; att: string | undefined } {
  return resolveMoodleEadUrls(
    env.MOODLE_EAD_GRADES_GET_URL,
    env.MOODLE_EAD_GRADES_ATT_URL,
    env.MOODLE_EAD_GRADES_REPORT_ID,
    EAD_GRADES_ACTIVE_REPORT_ID,
    EAD_GRADES_LEGACY_REPORT_IDS,
  );
}

/**
 * Resolve as URLs de Progresso EaD preservando os tokens configurados no ambiente
 * e migrando automaticamente referências legadas (ID 48 -> ID 66) quando não
 * houver sobrescrita explícita via MOODLE_EAD_PROGRESS_REPORT_ID.
 */
export function resolveMoodleEadProgressUrls(
  env: NodeJS.ProcessEnv = process.env,
): { get: string | undefined; att: string | undefined } {
  return resolveMoodleEadUrls(
    env.MOODLE_EAD_PROGRESS_GET_URL,
    env.MOODLE_EAD_PROGRESS_ATT_URL,
    env.MOODLE_EAD_PROGRESS_REPORT_ID,
    EAD_PROGRESS_ACTIVE_REPORT_ID,
    EAD_PROGRESS_LEGACY_REPORT_IDS,
  );
}

/**
 * Extrai o ID numérico do relatório SQL Adiado de uma URL do Moodle block_reports.
 */
export function extractMoodleDeferredReportId(
  url: string | undefined,
): string | null {
  if (!url) return null;

  const queryMatch = url.match(/[?&]id=(\d+)\b/i);
  if (queryMatch?.[1]) {
    return queryMatch[1];
  }

  const pathMatch = url.match(/\/def_report_json\/(\d+)\//i);
  if (pathMatch?.[1]) {
    return pathMatch[1];
  }

  return null;
}

/**
 * Retorna a lista centralizada de tarefas de sincronização AVA/Moodle
 * lendo dinamicamente as variáveis de ambiente.
 */
export function getAvaMoodleSyncTasks(
  env: NodeJS.ProcessEnv = process.env,
): AvaMoodleSyncTask[] {
  const eadProgress = resolveMoodleEadProgressUrls(env);
  const eadGrades = resolveMoodleEadGradesUrls(env);

  return [
    {
      name: 'ead',
      type: 'progress',
      get: eadProgress.get,
      att: eadProgress.att,
    },
    {
      name: 'ead',
      type: 'grades',
      get: eadGrades.get,
      att: eadGrades.att,
    },
    {
      name: 'uni',
      type: 'progress',
      get: env.MOODLE_UNI_PROGRESS_GET_URL,
      att: env.MOODLE_UNI_PROGRESS_ATT_URL,
    },
    {
      name: 'uni',
      type: 'grades',
      get: env.MOODLE_UNI_GRADES_GET_URL,
      att: env.MOODLE_UNI_GRADES_ATT_URL,
    },
    {
      name: 'uniego',
      type: 'progress',
      get: env.MOODLE_UNIEGO_PROGRESS_GET_URL,
      att: env.MOODLE_UNIEGO_PROGRESS_ATT_URL,
    },
    {
      name: 'uniego',
      type: 'grades',
      get: env.MOODLE_UNIEGO_GRADES_GET_URL,
      att: env.MOODLE_UNIEGO_GRADES_ATT_URL,
    },
    {
      name: 'raizes',
      type: 'progress',
      get: env.MOODLE_RAIZES_PROGRESS_GET_URL,
      att: env.MOODLE_RAIZES_PROGRESS_ATT_URL,
    },
    {
      name: 'raizes',
      type: 'grades',
      get: env.MOODLE_RAIZES_GRADES_GET_URL,
      att: env.MOODLE_RAIZES_GRADES_ATT_URL,
    },
    {
      name: 'eefn',
      type: 'progress',
      get: env.MOODLE_EEFN_PROGRESS_GET_URL,
      att: env.MOODLE_EEFN_PROGRESS_ATT_URL,
    },
    {
      name: 'eefn',
      type: 'grades',
      get: env.MOODLE_EEFN_GRADES_GET_URL,
      att: env.MOODLE_EEFN_GRADES_ATT_URL,
    },
    {
      name: 'pos',
      type: 'grades',
      get: env.MOODLE_POS_GRADES_GET_URL,
      att: env.MOODLE_POS_GRADES_ATT_URL,
    },
  ];
}
