import {
  timestamp,
  pgTable,
  text,
  primaryKey,
  boolean,
  unique,
  uniqueIndex,
  index,
  integer,
  numeric,
} from 'drizzle-orm/pg-core';
import { sql, relations } from 'drizzle-orm';

export const users = pgTable(
  'user',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name'),
    email: text('email').unique().notNull(),
    emailVerified: timestamp('emailVerified', { mode: 'date' }),
    image: text('image'),
    password: text('password'),
    externalId: text('external_id').unique(),
    authProvider: text('auth_provider').default('local'),
    isActive: boolean('isActive').default(true),
    userid: text('userid').unique(), // Ex: u2501234
    lastLoginAt: timestamp('lastLoginAt', { withTimezone: true, mode: 'date' }),
  },
  (t) => [index('idx_user_is_active').on(t.isActive)],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    token: text('token').unique().notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index('idx_pwd_reset_token').on(t.token),
    index('idx_pwd_reset_user').on(t.userId),
    index('idx_pwd_reset_email').on(t.email),
  ],
);

export const systemModules = pgTable(
  'system_module',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').unique().notNull(),
    slug: text('slug').unique().notNull(),
    description: text('description'),
    colorCode: text('colorCode').default('#27AE60').notNull(),
    iconClass: text('iconClass').default('ti-apps').notNull(),
    pathUrl: text('pathUrl').notNull(),
    isActive: boolean('isActive').default(true).notNull(),
    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [index('idx_system_module_is_active').on(t.isActive)],
);

export const usersSystemAccess = pgTable(
  'users_system_access',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    systemModuleId: text('systemModuleId')
      .notNull()
      .references(() => systemModules.id, { onDelete: 'cascade' }),
    grantedAt: timestamp('grantedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.systemModuleId] }),
    index('idx_users_system_access_module').on(t.systemModuleId),
  ],
);

export const groups = pgTable('group', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').unique().notNull(),
  description: text('description'),
});

export const userGroups = pgTable(
  'user_group',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    groupId: text('groupId')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.groupId] }),
    index('idx_user_group_group').on(t.groupId),
  ],
);

export const groupSystemAccess = pgTable(
  'group_system_access',
  {
    groupId: text('groupId')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    systemModuleId: text('systemModuleId')
      .notNull()
      .references(() => systemModules.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.systemModuleId] }),
    index('idx_group_system_access_module').on(t.systemModuleId),
  ],
);

export const auditLogs = pgTable(
  'audit_log',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text('userId').references(() => users.id, { onDelete: 'set null' }),
    userEmail: text('userEmail'),
    userName: text('userName'),
    action: text('action').notNull(),
    category: text('category').default('SYSTEM').notNull(), // 'AUTH' | 'USERS' | 'GROUPS' | 'SCHEDULING' | 'AVA_SYNC' | 'SYSTEM'
    status: text('status').default('SUCCESS').notNull(), // 'SUCCESS' | 'FAILURE' | 'WARNING'
    ipAddress: text('ipAddress'),
    userAgent: text('userAgent'),
    details: text('details'),
    timestamp: timestamp('timestamp', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index('idx_audit_log_user_timestamp').on(t.userId, t.timestamp),
    index('idx_audit_log_category').on(t.category),
    index('idx_audit_log_timestamp').on(t.timestamp),
  ],
);

// ==========================================
// Módulo: AVA Reports (Sincronização do Moodle)
// ==========================================

export const avaProgressReport = pgTable(
  'ava_progress_report',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').notNull(), // Ex: 'ead', 'uni', 'faceg'

    // Dados brutos vindos do json
    alunoId: text('aluno_id'),
    usuario: text('usuario'),
    aluno: text('aluno'),
    matricula: text('matricula'),
    userPhone1: text('user_phone1'),
    periodo: text('periodo'),
    subcategoria: text('subcategoria'),
    enrolmentStatus: text('enrolment_status'),
    lastaccess: text('lastaccess'),
    curso: text('curso'),
    fase1: text('fase1'),
    fase2: text('fase2'),
    fase3: text('fase3'),
    cursoPerfil: text('curso_perfil'),
    periodoPerfil: text('periodo_perfil'),
    unidadeFisica: text('unidade_fisica'),
    progressoTotal: text('progresso_total'),
    listaFase1: text('lista_fase1'),
    listaFase2: text('lista_fase2'),
    listaFase3: text('lista_fase3'),
    diasSemAcesso: text('dias_sem_acesso'),

    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_ava_progress').on(t.sourceInstitution, t.alunoId, t.curso),
    index('idx_ava_progress_institution_period').on(
      t.sourceInstitution,
      t.periodo,
    ),
    index('idx_ava_progress_profile_filters').on(
      t.sourceInstitution,
      t.periodo,
      t.cursoPerfil,
      t.periodoPerfil,
      t.unidadeFisica,
    ),
    index('idx_ava_progress_status').on(t.sourceInstitution, t.enrolmentStatus),
    index('idx_ava_progress_updated_at').on(t.updatedAt),
    index('idx_ava_progress_aluno_trgm').using(
      'gin',
      t.aluno.op('gin_trgm_ops'),
    ),
    index('idx_ava_progress_curso_trgm').using(
      'gin',
      t.curso.op('gin_trgm_ops'),
    ),
    index('idx_ava_progress_usuario_trgm').using(
      'gin',
      t.usuario.op('gin_trgm_ops'),
    ),
    index('idx_ava_progress_matricula_trgm').using(
      'gin',
      t.matricula.op('gin_trgm_ops'),
    ),
  ],
);

export const avaGradesReport = pgTable(
  'ava_grades_report',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').notNull(), // Ex: 'ead', 'uni', 'faceg'

    // Dados brutos vindos do json
    courseId: text('course_id'),
    courseFullname: text('course_fullname'),
    courseShortname: text('course_shortname'),
    userId: text('user_id'),
    userIdentification: text('user_identification'),
    userUsername: text('user_username'),
    studentName: text('student_name'),
    userEmail: text('user_email'),
    userPhone1: text('user_phone1'),
    userPhone2: text('user_phone2'),
    enrolmentStatus: text('enrolment_status'),
    cursoPerfil: text('curso_perfil'),
    periodoPerfil: text('periodo_perfil'),
    unidadeFisica: text('unidade_fisica'),
    periodo: text('periodo'),
    fase1: text('fase1'),
    fase2: text('fase2'),
    fase3: text('fase3'),
    media: text('media'),
    customCourse: text('custom_course'),
    lastaccess: text('lastaccess'),
    listaFase1: text('lista_fase1'),
    listaFase2: text('lista_fase2'),
    listaFase3: text('lista_fase3'),
    listaNotas: text('lista_notas'),

    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_ava_grades').on(t.sourceInstitution, t.userId, t.courseId),
    index('idx_ava_grades_institution_period').on(
      t.sourceInstitution,
      t.periodo,
    ),
    index('idx_ava_grades_profile_filters').on(
      t.sourceInstitution,
      t.periodo,
      t.cursoPerfil,
      t.periodoPerfil,
      t.unidadeFisica,
    ),
    index('idx_ava_grades_status').on(t.sourceInstitution, t.enrolmentStatus),
    index('idx_ava_grades_updated_at').on(t.updatedAt),
    index('idx_ava_grades_student_trgm').using(
      'gin',
      t.studentName.op('gin_trgm_ops'),
    ),
    index('idx_ava_grades_course_trgm').using(
      'gin',
      t.courseFullname.op('gin_trgm_ops'),
    ),
    index('idx_ava_grades_username_trgm').using(
      'gin',
      t.userUsername.op('gin_trgm_ops'),
    ),
    index('idx_ava_grades_identification_trgm').using(
      'gin',
      t.userIdentification.op('gin_trgm_ops'),
    ),
    index('idx_ava_grades_shortname_trgm').using(
      'gin',
      t.courseShortname.op('gin_trgm_ops'),
    ),
  ],
);

export const avaConsolidatedReport = pgTable(
  'ava_consolidated_report',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').notNull(),

    alunoId: text('aluno_id'),
    matricula: text('matricula'),
    usuario: text('usuario'),
    aluno: text('aluno'),
    email: text('email'),
    userPhone1: text('user_phone1'),
    periodo: text('periodo'),
    subcategoria: text('subcategoria'),
    curso: text('curso'),
    cursoPerfil: text('curso_perfil'),
    periodoPerfil: text('periodo_perfil'),
    unidadeFisica: text('unidade_fisica'),
    enrolmentStatus: text('enrolment_status'),
    lastaccess: text('lastaccess'),
    diasSemAcesso: text('dias_sem_acesso'),

    // Progresso
    progressoFase1: text('progresso_fase1'),
    progressoFase2: text('progresso_fase2'),
    progressoFase3: text('progresso_fase3'),
    progressoTotal: text('progresso_total'),
    progressoListaFase1: text('progresso_lista_fase1'),
    progressoListaFase2: text('progresso_lista_fase2'),
    progressoListaFase3: text('progresso_lista_fase3'),

    // Notas
    gradeId: text('grade_id'),
    notaFase1: text('nota_fase1'),
    notaFase2: text('nota_fase2'),
    notaFase3: text('nota_fase3'),
    mediaFinal: text('media_final'),
    notasListaFase1: text('notas_lista_fase1'),
    notasListaFase2: text('notas_lista_fase2'),
    notasListaFase3: text('notas_lista_fase3'),
    listaNotas: text('lista_notas'),

    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_ava_consolidated').on(t.sourceInstitution, t.alunoId, t.curso),
    index('idx_ava_consolidated_inst_period').on(
      t.sourceInstitution,
      t.periodo,
    ),
    index('idx_ava_consolidated_filters').on(
      t.sourceInstitution,
      t.periodo,
      t.cursoPerfil,
      t.periodoPerfil,
      t.unidadeFisica,
    ),
    index('idx_ava_consolidated_status').on(
      t.sourceInstitution,
      t.enrolmentStatus,
    ),
    index('idx_ava_consolidated_aluno_trgm').using(
      'gin',
      t.aluno.op('gin_trgm_ops'),
    ),
    index('idx_ava_consolidated_curso_trgm').using(
      'gin',
      t.curso.op('gin_trgm_ops'),
    ),
    index('idx_ava_consolidated_matricula_trgm').using(
      'gin',
      t.matricula.op('gin_trgm_ops'),
    ),
  ],
);

// ==========================================
// Módulo: Scheduling (Agendamento de Provas)
// ==========================================

export const locals = pgTable('local', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  nome: text('nome').notNull(),
  endereco: text('endereco').notNull(),
  linkLocal: text('link_local'),
  telefone: text('telefone'),
  status: boolean('status').default(true).notNull(),
  createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
  updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
});

export const opcaos = pgTable(
  'opcao',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    localId: text('localId')
      .notNull()
      .references(() => locals.id, { onDelete: 'cascade' }),
    data: timestamp('data', { mode: 'date' }).notNull(),
    hora: text('hora').notNull(),
    vagas: integer('vagas').notNull(),
    status: boolean('status').default(true).notNull(),
    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_opcao_local').on(t.localId),
    index('idx_opcao_data').on(t.data),
    index('idx_opcao_local_status_data').on(t.localId, t.status, t.data),
  ],
);

export const agendamentosMatricula = pgTable(
  'agendamentos_matricula',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    opcaoId: text('opcaoId')
      .notNull()
      .references(() => opcaos.id, { onDelete: 'cascade' }),
    matricula: text('matricula').notNull(),
    descricao: text('descricao').notNull(),
    status: text('status').default('ativo').notNull(),
    periodo: text('periodo').notNull(),
    data: timestamp('data', { mode: 'date' }).notNull(),
    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
    deletedAt: timestamp('deletedAt', { mode: 'date' }),
  },
  (t) => [
    uniqueIndex('unq_agendamento_matricula_periodo_ativo')
      .on(t.matricula, t.periodo)
      .where(
        sql`"deletedAt" IS NULL AND "status" IN ('ativo', 'presente', 'concluido')`,
      ),
    index('idx_agendamento_opcao').on(t.opcaoId),
    index('idx_agendamento_matricula').on(t.matricula),
    index('idx_agendamento_periodo_status').on(t.periodo, t.status),
  ],
);

// ==========================================
// Módulo: Nexus AVA Integration Tracker
// ==========================================

export const syncedTurmas = pgTable(
  'synced_turma',
  {
    unidadeEns: text('unidadeEns').notNull(),
    turmaId: text('turmaId').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.unidadeEns, t.turmaId] }),
    index('idx_synced_turmas_id').on(t.turmaId),
  ],
);

export const syncedUsuarios = pgTable(
  'synced_usuario',
  {
    unidadeEns: text('unidadeEns').notNull(),
    username: text('username').notNull(),
  },
  (t) => [primaryKey({ columns: [t.unidadeEns, t.username] })],
);

export const syncedMatriculas = pgTable(
  'synced_matricula',
  {
    unidadeEns: text('unidadeEns').notNull(),
    turma: text('turma').notNull(),
    username: text('username').notNull(),
    nivel: integer('nivel').notNull(), // 1=Professor / 2=Aluno
  },
  (t) => [
    primaryKey({ columns: [t.unidadeEns, t.turma, t.username, t.nivel] }),
    index('idx_synced_mat_lookup').on(t.turma, t.username),
  ],
);

export const integrationJobs = pgTable('integration_job', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  profile: text('profile').notNull(), // ex: tabula.yaml
  unidade: text('unidade').notNull(),
  periodo: text('periodo').notNull(),
  status: text('status').notNull(), // 'running', 'success', 'failed'
  logs: text('logs'),
  startedAt: timestamp('startedAt').defaultNow().notNull(),
  finishedAt: timestamp('finishedAt'),
});

export const avaOpenlms = pgTable('ava_openlms', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  unidadeEns: text('unidadeEns').unique().notNull(),
  urlSandbox: text('urlSandbox').notNull(),
  tokenSandbox: text('tokenSandbox').notNull(),
  urlProd: text('urlProd').notNull(),
  tokenProd: text('tokenProd').notNull(),
  status: boolean('status').default(true).notNull(),
});

// ==========================================
// Módulo: Academic (Cache Lyceum)
// ==========================================

export const academicTurma = pgTable(
  'academic_turma',
  {
    id: text('id').primaryKey(), // ID real do Lyceum
    turma: text('turma'),
    codTurma: text('cod_turma'),
    disciplina: text('disciplina'),
    nomeDisciplina: text('nome_disciplina'),
    codDisciplina: text('cod_disciplina'),
    curso: text('curso'),
    periodo: text('periodo'),
    serie: text('serie'),
    modelagem: text('modelagem'),
    cursoNome: text('curso_nome'),
    cursoInstituicao: text('curso_instituicao'),
    dataAtualizacao: timestamp('data_atualizacao', { mode: 'date' }),
    dataInicioTurma: timestamp('data_inicio_turma', { mode: 'date' }),
    dataFimTurma: timestamp('data_fim_turma', { mode: 'date' }),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_ac_turma_periodo').on(t.periodo),
    index('idx_ac_turma_periodo_disc').on(t.periodo, t.disciplina),
    index('idx_ac_turma_trgm').using('gin', t.turma.op('gin_trgm_ops')),
    index('idx_ac_turma_cod_trgm').using('gin', t.codTurma.op('gin_trgm_ops')),
    index('idx_ac_turma_disc_trgm').using(
      'gin',
      t.disciplina.op('gin_trgm_ops'),
    ),
    index('idx_ac_turma_nome_disc_trgm').using(
      'gin',
      t.nomeDisciplina.op('gin_trgm_ops'),
    ),
  ],
);

export const academicDiscente = pgTable(
  'academic_discente',
  {
    id: text('id').primaryKey(),
    nome: text('nome'),
    email: text('email'),
    cpf: text('cpf'),
    serie: text('serie'),
    turno: text('turno'),
    telefone: text('telefone'),
    cidade: text('cidade'),
    pais: text('pais'),
    curso: text('curso'),
    unidadeFisica: text('unidade_fisica'),
    nomeSocial: text('nome_social'),
    nomeUnidadeFisica: text('nome_unidade_fisica'),
    sobrenome: text('sobrenome'),
    sobrenomeSocial: text('sobrenome_social'),
    cursoNome: text('curso_nome'),
    cursoInstituicao: text('curso_instituicao'),
    matricula: text('matricula'),
    usuario: text('usuario'),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_ac_discente_mat').on(t.matricula),
    index('idx_ac_discente_curso_polo').on(t.curso, t.unidadeFisica),
    index('idx_ac_discente_nome_trgm').using('gin', t.nome.op('gin_trgm_ops')),
    index('idx_ac_discente_sobrenome_trgm').using(
      'gin',
      t.sobrenome.op('gin_trgm_ops'),
    ),
    index('idx_ac_discente_cpf_trgm').using('gin', t.cpf.op('gin_trgm_ops')),
    index('idx_ac_discente_mat_trgm').using(
      'gin',
      t.matricula.op('gin_trgm_ops'),
    ),
    index('idx_ac_discente_usu_trgm').using(
      'gin',
      t.usuario.op('gin_trgm_ops'),
    ),
  ],
);

export const academicDocente = pgTable(
  'academic_docente',
  {
    id: text('id').primaryKey(),
    nome: text('nome'),
    email: text('email'),
    cpf: text('cpf'),
    telefone: text('telefone'),
    cidade: text('cidade'),
    pais: text('pais'),
    sobrenome: text('sobrenome'),
    nomeSocial: text('nome_social'),
    sobrenomeSocial: text('sobrenome_social'),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_ac_docente_nome_trgm').using('gin', t.nome.op('gin_trgm_ops')),
    index('idx_ac_docente_sobrenome_trgm').using(
      'gin',
      t.sobrenome.op('gin_trgm_ops'),
    ),
    index('idx_ac_docente_cpf_trgm').using('gin', t.cpf.op('gin_trgm_ops')),
  ],
);

export const academicMatricula = pgTable(
  'academic_matricula',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    usuarioId: text('usuario_id').notNull(),
    turmaId: text('turma_id').notNull(),
    nivel: text('nivel').notNull(), // '1' docente, '2' discente
    ativo: text('ativo'),
    situacao: text('situacao'),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_ac_matricula').on(t.usuarioId, t.turmaId, t.nivel),
    index('idx_ac_matricula_usuario').on(t.usuarioId),
    index('idx_ac_matricula_turma').on(t.turmaId),
    index('idx_ac_mat_turma_nivel_ativo').on(t.turmaId, t.nivel, t.ativo),
  ],
);

// ==========================================
// Módulo: Tutoria & Inteligência Pedagógica
// ==========================================

export const tutoriaLogsAtividades = pgTable(
  'tutoria_logs_atividades',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').notNull(), // Ex: 'ead', 'uni', 'faceg'
    periodo: text('periodo').notNull(), // Ex: '2026-2'
    disciplinaId: text('disciplina_id').notNull(),
    disciplinaCodigo: text('disciplina_codigo'),
    disciplinaNome: text('disciplina_nome'),
    alunoId: text('aluno_id').notNull(),
    matricula: text('matricula'),
    alunoNome: text('aluno_nome'),
    alunoEmail: text('aluno_email'),
    unidadeTematicaNome: text('unidade_tematica_nome'),
    atividadeId: text('atividade_id').notNull(),
    tipoModulo: text('tipo_modulo'),
    conteudoNome: text('conteudo_nome'),
    qtdCliquesAcessos: integer('qtd_cliques_acessos').default(0),
    tempoConteudoMinutos: text('tempo_conteudo_minutos').default('0'),
    dataPrimeiroAcessoConteudo: text('data_primeiro_acesso_conteudo'),
    dataUltimoAcessoConteudo: text('data_ultimo_acesso_conteudo'),
    dataUltimoAcessoDisciplina: text('data_ultimo_acesso_disciplina'),
    dataUltimoLogin: text('data_ultimo_login'),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_tutoria_logs_atividades').on(
      t.sourceInstitution,
      t.periodo,
      t.disciplinaId,
      t.alunoId,
      t.atividadeId,
    ),
    index('idx_tutoria_logs_inst_periodo').on(t.sourceInstitution, t.periodo),
    index('idx_tutoria_logs_aluno_disc').on(t.alunoId, t.disciplinaId),
    index('idx_tutoria_logs_mat_disc').on(t.matricula, t.disciplinaCodigo),
    index('idx_tutoria_logs_fase').on(t.unidadeTematicaNome),
    index('idx_tutoria_logs_aluno_trgm').using(
      'gin',
      t.alunoNome.op('gin_trgm_ops'),
    ),
    index('idx_tutoria_logs_mat_trgm').using(
      'gin',
      t.matricula.op('gin_trgm_ops'),
    ),
    index('idx_tutoria_logs_disc_trgm').using(
      'gin',
      t.disciplinaNome.op('gin_trgm_ops'),
    ),
    index('idx_tutoria_logs_catalog').on(
      t.sourceInstitution,
      t.disciplinaId,
      t.atividadeId,
      t.updatedAt,
    ),
  ],
);

export const tutoriaEngajamentoAluno = pgTable(
  'tutoria_engajamento_aluno',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').notNull(),
    periodo: text('periodo').notNull(),
    disciplinaId: text('disciplina_id').notNull(),
    disciplinaCodigo: text('disciplina_codigo'),
    disciplinaNome: text('disciplina_nome'),
    alunoId: text('aluno_id').notNull(),
    matricula: text('matricula'),
    alunoNome: text('aluno_nome'),
    alunoEmail: text('aluno_email'),
    enrolmentStatus: text('enrolment_status').default('Ativo'),

    // Métricas calculadas
    tempoTotalMinutos: text('tempo_total_minutos').default('0'),
    tempoFase1Minutos: text('tempo_fase1_minutos').default('0'),
    tempoFase2Minutos: text('tempo_fase2_minutos').default('0'),
    tempoFase3Minutos: text('tempo_fase3_minutos').default('0'),
    tempoApresentacaoMinutos: text('tempo_apresentacao_minutos').default('0'),
    tempoOutrosMinutos: text('tempo_outros_minutos').default('0'),

    totalCliques: integer('total_cliques').default(0),
    totalAtividadesAcessadas: integer('total_atividades_acessadas').default(0),
    tempoLeituraMinutos: text('tempo_leitura_minutos').default('0'), // page, book, resource, folder
    tempoAvaliacoesMinutos: text('tempo_avaliacoes_minutos').default('0'), // quiz, assign

    // Indicadores para a IA
    grupoRiscoCalculado: text('grupo_risco_calculado'), // 'critico', 'atencao', 'procrastinacao', 'autonomo'
    scoreEngajamento: text('score_engajamento'), // 0 - 100

    // Datas agregadas de acesso
    dataUltimoAcesso: text('data_ultimo_acesso'),
    dataUltimoLogin: text('data_ultimo_login'),

    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_tutoria_engajamento_aluno').on(
      t.sourceInstitution,
      t.periodo,
      t.disciplinaId,
      t.alunoId,
    ),
    index('idx_tutoria_engaj_inst_periodo').on(t.sourceInstitution, t.periodo),
    index('idx_tutoria_engaj_mat').on(t.matricula),
    index('idx_tutoria_engaj_disc_cod').on(t.disciplinaCodigo),
    index('idx_tutoria_engaj_enrolment_status').on(t.enrolmentStatus),
    index('idx_tutoria_engaj_grupo_risco').on(t.grupoRiscoCalculado),
    index('idx_tutoria_engaj_aluno_trgm').using(
      'gin',
      t.alunoNome.op('gin_trgm_ops'),
    ),
  ],
);

export const tutoriaPlanosAcao = pgTable(
  'tutoria_planos_acao',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceInstitution: text('sourceInstitution').default('ead').notNull(),
    periodo: text('periodo').notNull(),
    titulo: text('titulo').notNull(),
    grupoTipo: text('grupo_tipo').notNull(), // 'critico', 'atencao', 'procrastinacao', 'autonomo'
    disciplinaCodigo: text('disciplina_codigo'),

    // Saída estruturada do CEIA Lumi 4B
    diagnosticoIa: text('diagnostico_ia'),
    pensamentoIa: text('pensamento_ia'), // Conteúdo da tag <think>...</think>
    orientacoesTutor: text('orientacoes_tutor'),
    templateMensagemWhatsapp: text('template_mensagem_whatsapp'),
    templateMensagemEmail: text('template_mensagem_email'),

    status: text('status').default('ativo').notNull(), // 'ativo', 'arquivado', 'concluido'
    criadoPorId: text('criado_por_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_tutoria_planos_periodo_grupo').on(t.periodo, t.grupoTipo),
    index('idx_tutoria_planos_status').on(t.status),
  ],
);

export const tutoriaAtendimentosKanban = pgTable(
  'tutoria_atendimentos_kanban',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    planoAcaoId: text('plano_acao_id').references(() => tutoriaPlanosAcao.id, {
      onDelete: 'cascade',
    }),
    sourceInstitution: text('sourceInstitution').default('ead').notNull(),
    periodo: text('periodo').notNull(),
    matricula: text('matricula').notNull(),
    alunoNome: text('aluno_nome'),
    alunoEmail: text('aluno_email'),
    disciplinaCodigo: text('disciplina_codigo'),
    disciplinaNome: text('disciplina_nome'),

    // Status das colunas do Kanban:
    // 'pendente', 'em_contato', 'aguardando_retorno', 'em_recuperacao', 'revertido', 'evadido'
    statusKanban: text('status_kanban').default('pendente').notNull(),

    tutorResponsavelId: text('tutor_responsavel_id').references(
      () => users.id,
      {
        onDelete: 'set null',
      },
    ),
    tutorIniciadorId: text('tutor_iniciador_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    observacoes: text('observacoes'),
    canalContatoUtilizado: text('canal_contato_utilizado'), // 'whatsapp', 'email', 'telefone', 'ava'
    ultimoContatoEm: timestamp('ultimo_contato_em', { mode: 'date' }),
    dataResolucao: timestamp('data_resolucao', { mode: 'date' }),
    ultimaIntervencaoEm: timestamp('ultima_intervencao_em', { mode: 'date' }),
    qtdIntervencoes: integer('qtd_intervencoes').default(0).notNull(),

    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_tutoria_kanban_status').on(t.statusKanban),
    index('idx_tutoria_kanban_mat').on(t.matricula),
    index('idx_tutoria_kanban_plano').on(t.planoAcaoId),
    index('idx_tutoria_kanban_tutor').on(t.tutorResponsavelId),
    index('idx_tutoria_kanban_tutor_iniciador').on(t.tutorIniciadorId),
    index('idx_tutoria_kanban_periodo').on(t.periodo),
  ],
);

export const tutoriaAtendimentosHistorico = pgTable(
  'tutoria_atendimentos_historico',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    atendimentoId: text('atendimento_id').references(
      () => tutoriaAtendimentosKanban.id,
      {
        onDelete: 'cascade',
      },
    ),
    matricula: text('matricula').notNull(),
    periodo: text('periodo').notNull(),
    sourceInstitution: text('sourceInstitution').default('ead').notNull(),
    tipoEvento: text('tipo_evento').notNull(),
    autorId: text('autor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    autorNome: text('autor_nome'),
    tutorResponsavelAnteriorId: text(
      'tutor_responsavel_anterior_id',
    ).references(() => users.id, {
      onDelete: 'set null',
    }),
    tutorResponsavelNovoId: text('tutor_responsavel_novo_id').references(
      () => users.id,
      {
        onDelete: 'set null',
      },
    ),
    estadoAnterior: text('estado_anterior'),
    estadoNovo: text('estado_novo'),
    canalContato: text('canal_contato'),
    observacoes: text('observacoes'),
    metadata: text('metadata'),
    createdAt: timestamp('createdAt', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_tutoria_hist_atendimento').on(t.atendimentoId),
    index('idx_tutoria_hist_matricula').on(t.matricula),
    index('idx_tutoria_hist_created_at').on(t.createdAt),
    index('idx_tutoria_hist_tipo').on(t.tipoEvento),
    index('idx_tutoria_hist_autor').on(t.autorId),
  ],
);

export const tutoriaAtendimentosKanbanRelations = relations(
  tutoriaAtendimentosKanban,
  ({ one, many }) => ({
    planoAcao: one(tutoriaPlanosAcao, {
      fields: [tutoriaAtendimentosKanban.planoAcaoId],
      references: [tutoriaPlanosAcao.id],
    }),
    tutorResponsavel: one(users, {
      fields: [tutoriaAtendimentosKanban.tutorResponsavelId],
      references: [users.id],
      relationName: 'kanbanTutorResponsavel',
    }),
    tutorIniciador: one(users, {
      fields: [tutoriaAtendimentosKanban.tutorIniciadorId],
      references: [users.id],
      relationName: 'kanbanTutorIniciador',
    }),
    historico: many(tutoriaAtendimentosHistorico),
  }),
);

export const tutoriaAtendimentosHistoricoRelations = relations(
  tutoriaAtendimentosHistorico,
  ({ one }) => ({
    atendimento: one(tutoriaAtendimentosKanban, {
      fields: [tutoriaAtendimentosHistorico.atendimentoId],
      references: [tutoriaAtendimentosKanban.id],
    }),
    autor: one(users, {
      fields: [tutoriaAtendimentosHistorico.autorId],
      references: [users.id],
      relationName: 'historicoAutor',
    }),
    tutorResponsavelAnterior: one(users, {
      fields: [tutoriaAtendimentosHistorico.tutorResponsavelAnteriorId],
      references: [users.id],
      relationName: 'historicoTutorAnterior',
    }),
    tutorResponsavelNovo: one(users, {
      fields: [tutoriaAtendimentosHistorico.tutorResponsavelNovoId],
      references: [users.id],
      relationName: 'historicoTutorNovo',
    }),
  }),
);

export const usersRelations = relations(users, ({ many }) => ({
  kanbanAtendimentosComoResponsavel: many(tutoriaAtendimentosKanban, {
    relationName: 'kanbanTutorResponsavel',
  }),
  kanbanAtendimentosComoIniciador: many(tutoriaAtendimentosKanban, {
    relationName: 'kanbanTutorIniciador',
  }),
  historicoComoAutor: many(tutoriaAtendimentosHistorico, {
    relationName: 'historicoAutor',
  }),
  historicoComoTutorAnterior: many(tutoriaAtendimentosHistorico, {
    relationName: 'historicoTutorAnterior',
  }),
  historicoComoTutorNovo: many(tutoriaAtendimentosHistorico, {
    relationName: 'historicoTutorNovo',
  }),
}));

export type TutoriaAtendimentoHistorico =
  typeof tutoriaAtendimentosHistorico.$inferSelect;
export type NewTutoriaAtendimentoHistorico =
  typeof tutoriaAtendimentosHistorico.$inferInsert;

export type TutoriaAtendimentoKanban =
  typeof tutoriaAtendimentosKanban.$inferSelect;
export type NewTutoriaAtendimentoKanban =
  typeof tutoriaAtendimentosKanban.$inferInsert;

export const tutoriaGrupos = pgTable('tutoria_grupos', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  slug: text('slug').notNull().unique(),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  ativo: boolean('ativo').default(true).notNull(),
  createdAt: timestamp('created_at', { mode: 'date' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date' }).defaultNow().notNull(),
});

export const tutoriaGrupoAlunos = pgTable(
  'tutoria_grupo_alunos',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    grupoId: text('grupo_id')
      .notNull()
      .references(() => tutoriaGrupos.id, { onDelete: 'cascade' }),
    sourceInstitution: text('sourceInstitution').default('ead').notNull(),
    matricula: text('matricula').notNull(),
    adicionadoPorId: text('adicionado_por_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    observacoes: text('observacoes'),
    createdAt: timestamp('created_at', { mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('unq_tutoria_grupo_alunos').on(
      t.grupoId,
      t.sourceInstitution,
      t.matricula,
    ),
    index('idx_tutoria_grupo_alunos_grupo').on(t.grupoId),
    index('idx_tutoria_grupo_alunos_mat').on(t.matricula),
    index('idx_tutoria_grupo_alunos_inst_mat').on(
      t.sourceInstitution,
      t.matricula,
    ),
  ],
);

export const tutoriaGruposRelations = relations(tutoriaGrupos, ({ many }) => ({
  alunos: many(tutoriaGrupoAlunos),
}));

export const tutoriaGrupoAlunosRelations = relations(
  tutoriaGrupoAlunos,
  ({ one }) => ({
    grupo: one(tutoriaGrupos, {
      fields: [tutoriaGrupoAlunos.grupoId],
      references: [tutoriaGrupos.id],
    }),
    adicionadoPor: one(users, {
      fields: [tutoriaGrupoAlunos.adicionadoPorId],
      references: [users.id],
    }),
  }),
);

export type TutoriaGrupo = typeof tutoriaGrupos.$inferSelect;
export type NewTutoriaGrupo = typeof tutoriaGrupos.$inferInsert;
export type TutoriaGrupoAluno = typeof tutoriaGrupoAlunos.$inferSelect;
export type NewTutoriaGrupoAluno = typeof tutoriaGrupoAlunos.$inferInsert;

export type TutoriaTipoEvento =
  | 'abertura'
  | 'mudanca_status'
  | 'contato_enviado'
  | 'intervencao_manual'
  | 'passagem_bastao'
  | 'finalizacao'
  | 'reabertura';

export type TutoriaCanalContato =
  | 'whatsapp'
  | 'email'
  | 'telefone'
  | 'ava'
  | 'outro';

// ============================================================================
// SUBMÓDULO: ACADEMIC GRADES (ESPELHAMENTO DE NOTAS E TURMAS 100% ONLINE)
// ============================================================================

export const academicOnlineTurmas = pgTable(
  'academic_online_turma',
  {
    id: text('id').primaryKey(), // ID original da turma no Lyceum (VW_AVA_TURMA.ID)
    turma: text('turma').notNull(), // Código da turma, ex: 'S01020114-INT-B20262'
    codTurma: text('cod_turma'),
    disciplina: text('disciplina').notNull(), // Código da disciplina, ex: '095440037'
    nomeDisciplina: text('nome_disciplina').notNull(),
    codDisciplina: text('cod_disciplina'),
    curso: text('curso'),
    cursoNome: text('curso_nome'),
    cursoInstituicao: text('curso_instituicao'),
    periodo: text('periodo').notNull(), // Ex: '2026/2'
    modelagem: text('modelagem').notNull().default('DISCIPLINA 100% ONLINE'),
    sourceInstitution: text('sourceInstitution').notNull().default('ead'),
    moodleCourseId: text('moodle_course_id'),
    moodleCourseFullname: text('moodle_course_fullname'),

    // Contadores agregados para renderização de dashboard sem count() síncrono
    totalAlunos: integer('total_alunos').notNull().default(0),
    totalMatriculados: integer('total_matriculados').notNull().default(0),
    totalSuspensos: integer('total_suspensos').notNull().default(0),
    totalCancelados: integer('total_cancelados').notNull().default(0),

    syncedAt: timestamp('synced_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_ac_online_turma_periodo').on(t.periodo),
    index('idx_ac_online_turma_inst').on(t.sourceInstitution),
    index('idx_ac_online_turma_disc').on(t.disciplina),
    index('idx_ac_online_turma_codigo').on(t.turma),
    index('idx_ac_online_turma_nome_trgm').using(
      'gin',
      t.nomeDisciplina.op('gin_trgm_ops'),
    ),
    index('idx_ac_online_turma_cod_trgm').using(
      'gin',
      t.turma.op('gin_trgm_ops'),
    ),
  ],
);

export const academicOnlineMatriculas = pgTable(
  'academic_online_matricula',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    turmaId: text('turma_id')
      .notNull()
      .references(() => academicOnlineTurmas.id, { onDelete: 'cascade' }),
    usuarioId: text('usuario_id').notNull(), // ID discente no Lyceum (VW_AVA_DISCENTE.ID)
    matricula: text('matricula').notNull(), // Número de matrícula institucional
    nomeAluno: text('nome_aluno').notNull(),
    emailAluno: text('email_aluno'),
    cpfAluno: text('cpf_aluno'),
    periodo: text('periodo').notNull(),

    // Status original Lyceum
    situacaoLyceum: text('situacao_lyceum'), // Ex: 'Matriculado', 'Suspenso', 'Cancelado', 'Trancado'
    ativoLyceum: text('ativo_lyceum'), // 'S' ou 'N'

    // Status normalizado para o submódulo
    statusMatricula: text('status_matricula').notNull(), // 'matriculado' | 'suspenso' | 'cancelado'
    enrolmentStatusAva: text('enrolment_status_ava'), // Status espelhado do Moodle

    // Regra de segurança institucional
    bloqueioLancamento: boolean('bloqueio_lancamento').notNull().default(false),

    syncedAt: timestamp('synced_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('unq_ac_online_mat_turma_aluno').on(t.turmaId, t.matricula),
    index('idx_ac_online_mat_turma').on(t.turmaId),
    index('idx_ac_online_mat_matricula').on(t.matricula),
    index('idx_ac_online_mat_usuario').on(t.usuarioId),
    index('idx_ac_online_mat_status').on(t.statusMatricula),
    index('idx_ac_online_mat_bloqueio').on(t.bloqueioLancamento),
    index('idx_ac_online_mat_aluno_trgm').using(
      'gin',
      t.nomeAluno.op('gin_trgm_ops'),
    ),
    index('idx_ac_online_mat_mat_trgm').using(
      'gin',
      t.matricula.op('gin_trgm_ops'),
    ),
  ],
);

export const academicOnlineNotas = pgTable(
  'academic_online_nota',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    turmaId: text('turma_id')
      .notNull()
      .references(() => academicOnlineTurmas.id, { onDelete: 'cascade' }),
    matriculaId: text('matricula_id')
      .notNull()
      .references(() => academicOnlineMatriculas.id, { onDelete: 'cascade' }),
    matricula: text('matricula').notNull(),
    sourceInstitution: text('sourceInstitution').notNull().default('ead'),
    moodleCourseId: text('moodle_course_id'),
    moodleUserId: text('moodle_user_id'),

    // Notas textuais brutas do AVA (para preservação de histórico e auditoria)
    va1Raw: text('va1_raw'),
    va2Raw: text('va2_raw'),
    va3Raw: text('va3_raw'),
    mediaRaw: text('media_raw'),

    // Notas normalizadas na escala 0 a 100 (arredondadas para cima)
    va1Nota: numeric('va1_nota', { precision: 5, scale: 2 }),
    va2Nota: numeric('va2_nota', { precision: 5, scale: 2 }),
    va3Nota: numeric('va3_nota', { precision: 5, scale: 2 }),
    mediaFinalNota: numeric('media_final_nota', { precision: 5, scale: 2 }),

    // Status individual de cada fase avaliativa
    va1Status: text('va1_status').notNull().default('Pendente'), // 'Pendente' | 'Lançada'
    va2Status: text('va2_status').notNull().default('Pendente'),
    va3Status: text('va3_status').notNull().default('Pendente'),

    // Detalhamento de atividades individuais (parseadas de lista_notas)
    itensVa1: text('itens_va1'),
    itensVa2: text('itens_va2'),
    itensVa3: text('itens_va3'),
    rawListaNotas: text('raw_lista_notas'),

    // Status de integração
    statusConsolidacao: text('status_consolidacao')
      .notNull()
      .default('pendente'), // 'sincronizado' | 'pendente' | 'divergente'
    divergenciaMotivo: text('divergencia_motivo'),

    lastAvaSyncAt: timestamp('last_ava_sync_at', { mode: 'date' }),
    updatedAt: timestamp('updatedAt', { mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('unq_ac_online_nota_turma_mat').on(t.turmaId, t.matricula),
    unique('unq_ac_online_nota_mat_id').on(t.matriculaId),
    index('idx_ac_online_nota_turma').on(t.turmaId),
    index('idx_ac_online_nota_mat').on(t.matricula),
    index('idx_ac_online_nota_mat_id').on(t.matriculaId),
    index('idx_ac_online_nota_status_cons').on(t.statusConsolidacao),
    index('idx_ac_online_nota_fase_status').on(
      t.va1Status,
      t.va2Status,
      t.va3Status,
    ),
  ],
);

export const academicOnlineTurmasRelations = relations(
  academicOnlineTurmas,
  ({ many }) => ({
    matriculas: many(academicOnlineMatriculas),
    notas: many(academicOnlineNotas),
  }),
);

export const academicOnlineMatriculasRelations = relations(
  academicOnlineMatriculas,
  ({ one }) => ({
    turma: one(academicOnlineTurmas, {
      fields: [academicOnlineMatriculas.turmaId],
      references: [academicOnlineTurmas.id],
    }),
    nota: one(academicOnlineNotas),
  }),
);

export const academicOnlineNotasRelations = relations(
  academicOnlineNotas,
  ({ one }) => ({
    turma: one(academicOnlineTurmas, {
      fields: [academicOnlineNotas.turmaId],
      references: [academicOnlineTurmas.id],
    }),
    matricula: one(academicOnlineMatriculas, {
      fields: [academicOnlineNotas.matriculaId],
      references: [academicOnlineMatriculas.id],
    }),
  }),
);

export type AcademicOnlineStatusMatricula =
  | 'matriculado'
  | 'suspenso'
  | 'cancelado';
export type AcademicOnlineStatusNota = 'Pendente' | 'Lançada';
export type AcademicOnlineStatusConsolidacao =
  | 'sincronizado'
  | 'pendente'
  | 'divergente';

export type AcademicOnlineTurma = typeof academicOnlineTurmas.$inferSelect;
export type AcademicOnlineTurmaInsert =
  typeof academicOnlineTurmas.$inferInsert;

export type AcademicOnlineMatricula =
  typeof academicOnlineMatriculas.$inferSelect;
export type AcademicOnlineMatriculaInsert =
  typeof academicOnlineMatriculas.$inferInsert;

export type AcademicOnlineNota = typeof academicOnlineNotas.$inferSelect;
export type AcademicOnlineNotaInsert = typeof academicOnlineNotas.$inferInsert;
