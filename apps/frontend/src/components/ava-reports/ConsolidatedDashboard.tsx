"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ConsolidatedTable } from "@/components/ava-reports/ConsolidatedTable"
import { ConsolidatedFilters } from "@/components/ava-reports/ConsolidatedFilters"
import { ConsolidatedActions } from "@/components/ava-reports/ConsolidatedActions"
import { ConsolidatedPagination } from "@/components/ava-reports/ConsolidatedPagination"
import { 
  Users, 
  TrendingUp, 
  Award, 
  AlertTriangle,
  PlayCircle,
  Clock,
  CheckCircle2,
  AlertCircle,
  BookOpen
} from "lucide-react"
import { DEFAULT_PERIOD } from "@/lib/academic-config"

function DonutChart({ 
  percent, 
  color, 
  label, 
  isAbsolute = false, 
  displayVal 
}: { 
  percent: number
  color: string
  label: string
  isAbsolute?: boolean
  displayVal?: string
}) {
  const radius = 24
  const circ = 2 * Math.PI * radius
  const fillPercent = isAbsolute ? percent * 10 : percent
  const strokeDashoffset = circ - (circ * Math.min(Math.max(fillPercent, 0), 100)) / 100

  return (
    <div className="flex flex-col items-center justify-center shrink-0 w-20 h-20 relative select-none">
      <svg className="w-18 h-18 transform -rotate-90">
        <circle
          cx="36"
          cy="36"
          r={radius}
          stroke="currentColor"
          strokeWidth="5"
          fill="transparent"
          className="text-[#F2F4F7] dark:text-slate-700/70"
        />
        <circle
          cx="36"
          cy="36"
          r={radius}
          stroke={color}
          strokeWidth="5"
          fill="transparent"
          strokeDasharray={circ}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[13px] font-black text-navy leading-none font-mono">
          {displayVal ? displayVal : isAbsolute ? percent.toFixed(1) : `${Math.round(percent)}%`}
        </span>
        <span className="text-[6px] font-extrabold text-[#9AA0AC] uppercase mt-0.5 tracking-wider">{label}</span>
      </div>
    </div>
  )
}

function PhaseBar({ 
  label, 
  value, 
  isPercent = true, 
  status = 'default' 
}: { 
  label: string
  value: number
  isPercent?: boolean
  status?: 'success' | 'warning' | 'danger' | 'default'
}) {
  const barColor =
    status === 'success' ? 'bg-[#27AE60]' : 
    status === 'danger' ? 'bg-red-500' :
    status === 'warning' ? 'bg-amber-500' : 'bg-[#1976D2]'

  const textColor =
    status === 'success' ? 'text-green-700' :
    status === 'danger' ? 'text-red-600' :
    status === 'warning' ? 'text-amber-600' : 'text-slate-700'

  const fillWidth = isPercent ? Math.min(100, Math.max(0, value)) : Math.min(100, Math.max(0, value * 10))

  return (
    <div className="flex items-center gap-1.5 text-[10px] py-0.5">
      <PlayCircle className="w-3 h-3 text-[#9AA0AC] shrink-0" />
      <span className="text-[#5F6775] w-12 shrink-0 font-medium">{label}</span>
      
      <div className="flex-1 bg-slate-100 rounded-full h-1.5 overflow-hidden ml-0.5">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${fillWidth}%` }} />
      </div>
      <span className={`font-bold w-10 text-right font-mono ${textColor}`}>
        {isPercent ? `${Math.round(value)}%` : value.toFixed(1)}
      </span>
    </div>
  )
}

const INSTITUTION_CONFIG: Record<string, { title: string; badge: string; lmsLabel: string }> = {
  ead: {
    title: "EaD Graduação",
    badge: "EaD Graduação",
    lmsLabel: "Moodle OpenLMS",
  },
  uni: {
    title: "UniEVANGÉLICA",
    badge: "Online Uni",
    lmsLabel: "Moodle Presencial",
  },
  uniego: {
    title: "UNIEGO / FAEGO",
    badge: "Online UNIEGO",
    lmsLabel: "Moodle UNIEGO",
  },
  raizes: {
    title: "Faculdade Raízes",
    badge: "Online Raízes",
    lmsLabel: "Moodle Raízes",
  },
  eefn: {
    title: "EEFN / Colégios AEE",
    badge: "Online EEFN",
    lmsLabel: "Moodle EEFN",
  },
}

interface ConsolidatedDashboardProps {
  reportData: any
  filters: any
  institution?: string
}

export function ConsolidatedDashboard({ reportData, filters, institution = "ead" }: ConsolidatedDashboardProps) {
  const {
    data = [],
    total_records = 0,
    total_pages = 1,
    page = 1,
    size = 15,
    average_progress = 0,
    average_fase1 = 0,
    average_fase2 = 0,
    average_fase3 = 0,
    average_grade = 0,
    average_nota_fase1 = 0,
    average_nota_fase2 = 0,
    average_nota_fase3 = 0,
    below_approval = 0,
    above_approval = 0,
    on_track_progress = 0,
    no_access_count = 0,
    fase1_alunos_abaixo_100 = 0,
    fase1_alunos_zero = 0,
    fase2_alunos_abaixo_88 = 0,
    fase3_alunos_abaixo_100 = 0,
    fase1_matriculas_abaixo_100 = 0,
    fase1_matriculas_zero = 0,
    fase2_matriculas_abaixo_88 = 0,
    fase3_matriculas_abaixo_100 = 0,
    total_alunos_unicos = 0,
    total_disciplinas = 0,
    unique_periodos = [DEFAULT_PERIOD, "2026-1", "2025-2"],
    unique_polos = [],
    unique_cursos = [],
    last_sync = null,
    next_sync = null,
  } = reportData || {}

  const instConfig = INSTITUTION_CONFIG[institution] || {
    title: institution.toUpperCase(),
    badge: institution.toUpperCase(),
    lmsLabel: "Moodle AVA",
  }

  // Métricas auxiliares de porcentagem
  const percentBelowApproval = total_records > 0 ? Math.round((below_approval / total_records) * 100) : 0
  const percentAboveApproval = total_records > 0 ? Math.round((above_approval / total_records) * 100) : 0
  const percentOnTrack = total_records > 0 ? Math.round((on_track_progress / total_records) * 100) : 0
  const percentNoAccess = total_records > 0 ? ((no_access_count / total_records) * 100).toFixed(1) : "0"
  const percentWithAccess = total_records > 0 ? Math.max(0, 100 - Number(percentNoAccess)).toFixed(1) : "100"
  const percentAlunosFase1Abaixo100 = total_alunos_unicos > 0 ? Math.round((fase1_alunos_abaixo_100 / total_alunos_unicos) * 100) : 0
  const percentAlunosFase1Zero = total_alunos_unicos > 0 ? Math.round((fase1_alunos_zero / total_alunos_unicos) * 100) : 0
  const percentAlunosFase2Abaixo88 = total_alunos_unicos > 0 ? Math.round((fase2_alunos_abaixo_88 / total_alunos_unicos) * 100) : 0
  const percentAlunosFase3Abaixo100 = total_alunos_unicos > 0 ? Math.round((fase3_alunos_abaixo_100 / total_alunos_unicos) * 100) : 0
  const percentMatFase1Abaixo100 = total_records > 0 ? Math.round((fase1_matriculas_abaixo_100 / total_records) * 100) : 0
  const percentMatFase1Zero = total_records > 0 ? Math.round((fase1_matriculas_zero / total_records) * 100) : 0
  const percentMatFase2Abaixo88 = total_records > 0 ? Math.round((fase2_matriculas_abaixo_88 / total_records) * 100) : 0
  const percentMatFase3Abaixo100 = total_records > 0 ? Math.round((fase3_matriculas_abaixo_100 / total_records) * 100) : 0

  // Status de notas
  const getGradeStatus = (val: number): 'success' | 'warning' | 'danger' => {
    if (val >= 60.0 || (val >= 6.0 && val <= 10.0)) return 'success'
    if (val >= 30.0 || (val >= 3.0 && val < 6.0)) return 'warning'
    return 'danger'
  }

  const getProgressStatus = (val: number): 'success' | 'warning' | 'danger' => {
    if (val >= 70) return 'success'
    if (val >= 40) return 'warning'
    return 'danger'
  }

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* Cabeçalho da Página */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-navy text-white text-[10px] font-extrabold uppercase tracking-wider">
              {instConfig.badge}
            </span>
            <span className="text-xs text-gray-4 font-semibold">{instConfig.lmsLabel}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy mt-1 tracking-tight">
            Relatório Acadêmico AVA — {instConfig.title}
          </h1>
          <p className="text-xs text-gray-5 mt-0.5">
            Acompanhamento 360° de engajamento, tarefas concluídas e desempenho acadêmico em tempo real.
          </p>
        </div>

        <ConsolidatedActions
          filters={filters}
          institution={institution}
          lastSync={last_sync}
          nextSync={next_sync}
        />
      </div>

      {/* Grid de 4 Cards de Métricas Consolidadas Ricas */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Card 1: Panorama de Matrículas & Acesso */}
        <Card className="border-t-4 border-navy shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
          <div>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider">Matrículas & Acesso</CardTitle>
              <span className="text-[10px] font-bold text-navy bg-navy/5 dark:bg-slate-800 dark:text-slate-200 px-2 py-0.5 rounded-full font-mono">
                {percentWithAccess}% ativos
              </span>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="flex items-center gap-3">
                <div className="flex flex-col items-center justify-center shrink-0 w-20 h-20 bg-slate-50 border border-slate-200/80 rounded-2xl shadow-2xs">
                  <span className="text-[19px] font-black text-navy font-mono leading-none tracking-tight">
                    {total_alunos_unicos.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-[7.5px] font-extrabold text-[#9AA0AC] uppercase mt-1.5 tracking-wider">
                    ALUNOS
                  </span>
                </div>
                <div className="flex-1 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Matrículas Ativas:</span>
                    <strong className="text-navy font-mono font-bold">{total_records.toLocaleString('pt-BR')}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Disciplinas:</span>
                    <strong className="text-navy font-mono font-bold">{total_disciplinas.toLocaleString('pt-BR')}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Sem Acesso:</span>
                    <strong className="text-rose-600 font-mono font-bold">{no_access_count.toLocaleString('pt-BR')} ({percentNoAccess}%)</strong>
                  </div>
                </div>
              </div>
            </CardContent>
          </div>
          <div className="px-5 py-2 border-t border-slate-100 flex justify-between items-center bg-slate-50/50 text-[10px]">
            <span className="text-slate-400 font-semibold uppercase tracking-wider">Total Geral</span>
            <span className="font-mono font-black text-navy">{total_records.toLocaleString('pt-BR')} matrículas</span>
          </div>
        </Card>

        {/* Card 2: Progresso Acadêmico (Donut Total + PhaseBars F1, F2, F3) */}
        <Card className="border-t-4 border-[#27AE60] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
          <div>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider">Progresso das Atividades</CardTitle>
              <span className="text-[10px] font-bold text-green-700 bg-green-50 px-2 py-0.5 rounded-full font-mono">
                Média {average_progress}%
              </span>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="flex items-center gap-3">
                <DonutChart 
                  percent={average_progress} 
                  color="#27AE60" 
                  label="PROG." 
                />
                <div className="flex-1 space-y-0.5">
                  <PhaseBar 
                    label="Fase 01" 
                    value={average_fase1} 
                    status={getProgressStatus(average_fase1)} 
                  />
                  <PhaseBar 
                    label="Fase 02" 
                    value={average_fase2} 
                    status={getProgressStatus(average_fase2)} 
                  />
                  <PhaseBar 
                    label="Fase 03" 
                    value={average_fase3} 
                    status={getProgressStatus(average_fase3)} 
                  />
                </div>
              </div>
            </CardContent>
          </div>
          <div className="px-5 py-2 border-t border-slate-100 flex justify-between items-center bg-slate-50/50 text-[10px]">
            <span className="text-slate-400 font-semibold uppercase tracking-wider">Progresso em Dia (&gt; 70%)</span>
            <span className="font-mono font-black text-green-700">{percentOnTrack}%</span>
          </div>
        </Card>

        {/* Card 3: Desempenho e Notas (Donut Média + PhaseBars F1, F2, F3) */}
        <Card className="border-t-4 border-[#1976D2] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
          <div>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider">Desempenho & Notas</CardTitle>
              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full font-mono">
                Média {average_grade > 10 ? (average_grade / 10).toFixed(1) : average_grade} / 10
              </span>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="flex items-center gap-3">
                <DonutChart 
                  percent={average_grade > 10 ? average_grade / 10 : average_grade} 
                  color="#1976D2" 
                  label="MÉDIA" 
                  isAbsolute
                  displayVal={average_grade > 10 ? (average_grade / 10).toFixed(1) : average_grade.toFixed(1)}
                />
                <div className="flex-1 space-y-0.5">
                  <PhaseBar 
                    label="Fase 01" 
                    value={average_nota_fase1 > 10 ? average_nota_fase1 / 10 : average_nota_fase1} 
                    isPercent={false}
                    status={getGradeStatus(average_nota_fase1)} 
                  />
                  <PhaseBar 
                    label="Fase 02" 
                    value={average_nota_fase2 > 10 ? average_nota_fase2 / 10 : average_nota_fase2} 
                    isPercent={false}
                    status={getGradeStatus(average_nota_fase2)} 
                  />
                  <PhaseBar 
                    label="Fase 03" 
                    value={average_nota_fase3 > 10 ? average_nota_fase3 / 10 : average_nota_fase3} 
                    isPercent={false}
                    status={getGradeStatus(average_nota_fase3)} 
                  />
                </div>
              </div>
            </CardContent>
          </div>
          <div className="px-5 py-2 border-t border-slate-100 flex justify-between items-center bg-slate-50/50 text-[10px]">
            <span className="text-slate-400 font-semibold uppercase tracking-wider">Acima da Média (&ge; 6.0)</span>
            <span className="font-mono font-black text-blue-700">{percentAboveApproval}%</span>
          </div>
        </Card>

        {/* Card 4: Atenção Pedagógica & Risco Acadêmico */}
        <Card className="border-t-4 border-amber-500 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
          <div>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider">Atenção Pedagógica</CardTitle>
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full font-mono">
                {percentBelowApproval}% em alerta
              </span>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="flex items-center gap-3">
                <DonutChart 
                  percent={percentBelowApproval} 
                  color="#F59E0B" 
                  label="ALERTA" 
                />
                <div className="flex-1 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 text-amber-500" /> Nota &lt; 6.0:
                    </span>
                    <strong className="text-amber-700 font-mono font-bold">{below_approval} ({percentBelowApproval}%)</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium flex items-center gap-1">
                      <Clock className="w-3 h-3 text-rose-500" /> Sem Acesso:
                    </span>
                    <strong className="text-rose-600 font-mono font-bold">{no_access_count} ({percentNoAccess}%)</strong>
                  </div>
                </div>
              </div>
            </CardContent>
          </div>
          <div className="px-5 py-2 border-t border-slate-100 flex justify-between items-center bg-slate-50/50 text-[10px]">
            <span className="text-slate-400 font-semibold uppercase tracking-wider">Foco da Tutoria</span>
            <span className="font-mono font-black text-amber-700">{below_approval + no_access_count} matrículas</span>
          </div>
        </Card>

      </div>

      {/* Contadores de Engajamento por Fase */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-l-4 border-amber-500 shadow-sm hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider block">
                  Fase 01 • Abaixo de 100%
                </span>
                <p className="text-sm font-extrabold text-navy leading-tight mt-0.5">
                  Alunos Abaixo de 100% na Fase 01
                </p>
                <p className="text-[11px] text-[#5F6775] mt-0.5">
                  Estudantes com atividades pendentes de conclusão na 1ª etapa
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-black text-amber-700 font-mono leading-none">
                {fase1_alunos_abaixo_100.toLocaleString('pt-BR')} alunos
              </div>
              <div className="text-[10px] font-semibold text-[#5F6775] mt-1 font-mono">
                {percentAlunosFase1Abaixo100}% dos alunos
              </div>
              <div className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 font-mono">
                {fase1_matriculas_abaixo_100.toLocaleString('pt-BR')} matrículas ({percentMatFase1Abaixo100}%)
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-rose-500 shadow-sm hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-rose-600" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider block">
                  Fase 01 • Com 0% de Progresso
                </span>
                <p className="text-sm font-extrabold text-navy leading-tight mt-0.5">
                  Alunos com 0% na Fase 01
                </p>
                <p className="text-[11px] text-[#5F6775] mt-0.5">
                  Estudantes sem nenhuma atividade concluída na 1ª etapa
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-black text-rose-600 font-mono leading-none">
                {fase1_alunos_zero.toLocaleString('pt-BR')} alunos
              </div>
              <div className="text-[10px] font-semibold text-[#5F6775] mt-1 font-mono">
                {percentAlunosFase1Zero}% dos alunos
              </div>
              <div className="inline-block mt-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700 font-mono">
                {fase1_matriculas_zero.toLocaleString('pt-BR')} matrículas ({percentMatFase1Zero}%)
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-orange-500 shadow-sm hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-orange-600" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider block">
                  Fase 02 • Abaixo de 88%
                </span>
                <p className="text-sm font-extrabold text-navy leading-tight mt-0.5">
                  Alunos Abaixo de 88% na Fase 02
                </p>
                <p className="text-[11px] text-[#5F6775] mt-0.5">
                  Estudantes com progresso inferior a 88% na 2ª etapa
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-black text-orange-700 font-mono leading-none">
                {fase2_alunos_abaixo_88.toLocaleString('pt-BR')} alunos
              </div>
              <div className="text-[10px] font-semibold text-[#5F6775] mt-1 font-mono">
                {percentAlunosFase2Abaixo88}% dos alunos
              </div>
              <div className="inline-block mt-1 px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-[10px] font-bold text-orange-800 font-mono">
                {fase2_matriculas_abaixo_88.toLocaleString('pt-BR')} matrículas ({percentMatFase2Abaixo88}%)
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-indigo-500 shadow-sm hover:shadow-md transition-shadow">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-indigo-600" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#9AA0AC] uppercase tracking-wider block">
                  Fase 03 • Abaixo de 100%
                </span>
                <p className="text-sm font-extrabold text-navy leading-tight mt-0.5">
                  Alunos Abaixo de 100% na Fase 03
                </p>
                <p className="text-[11px] text-[#5F6775] mt-0.5">
                  Estudantes com atividades pendentes de conclusão na 3ª etapa
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-black text-indigo-700 font-mono leading-none">
                {fase3_alunos_abaixo_100.toLocaleString('pt-BR')} alunos
              </div>
              <div className="text-[10px] font-semibold text-[#5F6775] mt-1 font-mono">
                {percentAlunosFase3Abaixo100}% dos alunos
              </div>
              <div className="inline-block mt-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-800 font-mono">
                {fase3_matriculas_abaixo_100.toLocaleString('pt-BR')} matrículas ({percentMatFase3Abaixo100}%)
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Barra de Filtros */}
      <ConsolidatedFilters 
        uniquePeriodos={unique_periodos}
        uniquePolos={unique_polos}
        uniqueCursos={unique_cursos}
        institution={institution}
      />

      {/* Tabela Unificada com Colunas Duplas e Modal */}
      <ConsolidatedTable
        data={data}
        showEadCourseMetadata={institution.toLowerCase() === "ead"}
      />

      {/* Paginação */}
      <ConsolidatedPagination
        currentPage={page}
        totalPages={total_pages}
        totalRecords={total_records}
        pageSize={size}
      />
    </div>
  )
}
