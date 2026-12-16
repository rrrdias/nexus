"use client"

import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { useState, useTransition, useRef, useEffect } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Search, X, Filter, RotateCcw } from "lucide-react"
import { DEFAULT_PERIOD } from "@/lib/academic-config"

interface ConsolidatedFiltersProps {
  uniquePeriodos?: string[]
  uniquePolos?: string[]
  uniqueCursos?: string[]
  institution?: string
}

const VA_PENDENCY_OPTIONS = [
  { value: "va1", label: "Não realizou a 1ª VA" },
  { value: "va2_obj", label: "Não realizou a 2ª VA Objetiva" },
  { value: "va2_sub", label: "Não realizou a 2ª VA Subjetiva" },
  { value: "va3", label: "Não realizou a 3ª VA" },
] as const

const VALID_VA_PENDENCY_VALUES = new Set<string>(VA_PENDENCY_OPTIONS.map((o) => o.value))

function parseVaPendencyParam(raw: string | null): string[] {
  if (!raw) return []
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter((v) => VALID_VA_PENDENCY_VALUES.has(v)),
    ),
  )
}

export function ConsolidatedFilters({ 
  uniquePeriodos = [DEFAULT_PERIOD, "2026-1", "2025-2", "2025-1"], 
  uniquePolos = [], 
  uniqueCursos = [],
  institution = "",
}: ConsolidatedFiltersProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [isOpen, setIsOpen] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)
  const isEad = institution.toLowerCase() === "ead"

  const [filters, setFilters] = useState({
    search: searchParams.get("search") || "",
    periodo: searchParams.get("periodo") !== null ? searchParams.get("periodo")! : DEFAULT_PERIOD,
    unidade_fisica: searchParams.get("unidade_fisica") || "",
    curso: searchParams.get("curso") || "",
    enrolment_status: searchParams.get("enrolment_status") || "",
    lastaccess: searchParams.get("lastaccess") || "",
    progresso_fase1: searchParams.get("progresso_fase1") || "",
    progresso_fase2: searchParams.get("progresso_fase2") || "",
    progresso_fase3: searchParams.get("progresso_fase3") || "",
    tipo_turma: searchParams.get("tipo_turma") || "",
    unidades_tematicas: searchParams.get("unidades_tematicas") || "",
    pendencia_va: parseVaPendencyParam(searchParams.get("pendencia_va")),
  })

  // Sincroniza estado local quando searchParams mudam (ex.: Voltar/Avançar ou Sidebar)
  useEffect(() => {
    setFilters({
      search: searchParams.get("search") || "",
      periodo: searchParams.get("periodo") !== null ? searchParams.get("periodo")! : DEFAULT_PERIOD,
      unidade_fisica: searchParams.get("unidade_fisica") || "",
      curso: searchParams.get("curso") || "",
      enrolment_status: searchParams.get("enrolment_status") || "",
      lastaccess: searchParams.get("lastaccess") || "",
      progresso_fase1: searchParams.get("progresso_fase1") || "",
      progresso_fase2: searchParams.get("progresso_fase2") || "",
      progresso_fase3: searchParams.get("progresso_fase3") || "",
      tipo_turma: searchParams.get("tipo_turma") || "",
      unidades_tematicas: searchParams.get("unidades_tematicas") || "",
      pendencia_va: parseVaPendencyParam(searchParams.get("pendencia_va")),
    })
  }, [searchParams])

  // Close popover when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const handleApply = () => {
    const params = new URLSearchParams(searchParams.toString())

    if (filters.search) params.set("search", filters.search)
    else params.delete("search")

    if (filters.periodo) params.set("periodo", filters.periodo)
    else params.delete("periodo")

    if (filters.unidade_fisica) params.set("unidade_fisica", filters.unidade_fisica)
    else params.delete("unidade_fisica")

    if (filters.curso) params.set("curso", filters.curso)
    else params.delete("curso")

    if (filters.enrolment_status) params.set("enrolment_status", filters.enrolment_status)
    else params.delete("enrolment_status")

    if (filters.lastaccess) params.set("lastaccess", filters.lastaccess)
    else params.delete("lastaccess")

    if (filters.progresso_fase1) params.set("progresso_fase1", filters.progresso_fase1)
    else params.delete("progresso_fase1")

    if (filters.progresso_fase2) params.set("progresso_fase2", filters.progresso_fase2)
    else params.delete("progresso_fase2")

    if (filters.progresso_fase3) params.set("progresso_fase3", filters.progresso_fase3)
    else params.delete("progresso_fase3")

    if (isEad && filters.tipo_turma) params.set("tipo_turma", filters.tipo_turma)
    else params.delete("tipo_turma")

    if (isEad && filters.unidades_tematicas) params.set("unidades_tematicas", filters.unidades_tematicas)
    else params.delete("unidades_tematicas")

    if (isEad && filters.pendencia_va.length > 0) {
      params.set("pendencia_va", filters.pendencia_va.join(","))
    } else {
      params.delete("pendencia_va")
    }

    params.set("page", "1") // Reset to page 1 on filter
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`)
      setIsOpen(false)
    })
  }

  const toggleVaPendency = (value: string) => {
    setFilters((prev) => {
      const exists = prev.pendencia_va.includes(value)
      const nextSet = new Set(prev.pendencia_va)
      if (exists) nextSet.delete(value)
      else nextSet.add(value)
      const ordered = VA_PENDENCY_OPTIONS.map((o) => o.value).filter((v) =>
        nextSet.has(v),
      )
      return { ...prev, pendencia_va: ordered }
    })
  }

  const handleClear = () => {
    setFilters({
      search: "",
      periodo: DEFAULT_PERIOD,
      unidade_fisica: "",
      curso: "",
      enrolment_status: "",
      lastaccess: "",
      progresso_fase1: "",
      progresso_fase2: "",
      progresso_fase3: "",
      tipo_turma: "",
      unidades_tematicas: "",
      pendencia_va: [],
    })
    startTransition(() => {
      router.push(pathname)
      setIsOpen(false)
    })
  }

  const activeFiltersCount =
    [
      filters.unidade_fisica,
      filters.curso,
      filters.enrolment_status,
      filters.lastaccess,
      filters.progresso_fase1,
      filters.progresso_fase2,
      filters.progresso_fase3,
      isEad ? filters.tipo_turma : "",
      isEad ? filters.unidades_tematicas : "",
      filters.periodo !== DEFAULT_PERIOD ? "periodo" : null,
    ].filter(Boolean).length + (isEad ? filters.pendencia_va.length : 0)

  const urlPeriodo = searchParams.get("periodo")
  const hasUrlFilters =
    Boolean(searchParams.get("search")) ||
    Boolean(searchParams.get("unidade_fisica")) ||
    Boolean(searchParams.get("curso")) ||
    Boolean(searchParams.get("enrolment_status")) ||
    Boolean(searchParams.get("lastaccess")) ||
    Boolean(searchParams.get("progresso_fase1")) ||
    Boolean(searchParams.get("progresso_fase2")) ||
    Boolean(searchParams.get("progresso_fase3")) ||
    Boolean(isEad && searchParams.get("tipo_turma")) ||
    Boolean(isEad && searchParams.get("unidades_tematicas")) ||
    Boolean(isEad && parseVaPendencyParam(searchParams.get("pendencia_va")).length > 0) ||
    (urlPeriodo !== null && urlPeriodo !== DEFAULT_PERIOD)

  const hasAnyActiveFilter =
    activeFiltersCount > 0 ||
    filters.search.trim().length > 0 ||
    hasUrlFilters


  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-gray-2 shadow-sm select-none">
      {/* Busca Rápida */}
      <div className="relative flex-1 min-w-[260px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-4" />
        <Input
          placeholder="Buscar por aluno, matrícula, e-mail ou curso..."
          value={filters.search}
          onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
          onKeyDown={(e) => e.key === "Enter" && handleApply()}
          className="pl-9 pr-8 text-xs bg-gray-50/50 border-gray-2 focus:bg-white h-10 rounded-lg"
        />
        {filters.search && (
          <button
            type="button"
            onClick={() => { setFilters(prev => ({ ...prev, search: "" })); }}
            aria-label="Limpar busca"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-4 hover:text-gray-6 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Botões de Ação & Filtros Avançados */}
      <div className="flex items-center gap-2">
        <Button
          onClick={handleApply}
          disabled={isPending}
          className="bg-navy hover:bg-navy-light text-white text-xs font-bold h-10 px-4 rounded-lg shadow-sm"
        >
          {isPending ? "Buscando..." : "Buscar"}
        </Button>

        {/* Popover de Filtros Avançados */}
        <div className="relative" ref={popoverRef}>
          <Button
            type="button"
            variant="outline"
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={() => setIsOpen(!isOpen)}
            className={`h-10 px-3 text-xs font-semibold rounded-lg border-gray-2 gap-1.5 ${
              activeFiltersCount > 0 ? "border-green-brand text-green-dark bg-green-50/40" : "text-gray-6"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros</span>
            {activeFiltersCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-green-brand text-navy text-[10px] font-black flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </Button>

          {isOpen && (
            <div
              role="dialog"
              aria-label="Filtros avançados"
              className="absolute right-0 top-12 w-80 max-h-[80vh] overflow-y-auto bg-white border border-gray-2 shadow-2xl rounded-2xl p-5 z-50 animate-in fade-in zoom-in-95 duration-150 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-gray-1 pb-3">
                <h4 className="text-sm font-extrabold text-navy">Filtros Avançados</h4>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Fechar filtros"
                  className="text-gray-4 hover:text-gray-6 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Período */}
              <div className="space-y-1">
                <label htmlFor="filter-periodo" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Período Letivo</label>
                <select
                  id="filter-periodo"
                  value={filters.periodo}
                  onChange={(e) => setFilters(prev => ({ ...prev, periodo: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos os Períodos</option>
                  {uniquePeriodos.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              {/* Polo / Unidade Física */}
              <div className="space-y-1">
                <label htmlFor="filter-polo" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Polo (Unidade Física)</label>
                <select
                  id="filter-polo"
                  value={filters.unidade_fisica}
                  onChange={(e) => setFilters(prev => ({ ...prev, unidade_fisica: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos os Polos</option>
                  {uniquePolos.map(polo => (
                    <option key={polo} value={polo}>{polo}</option>
                  ))}
                </select>
              </div>

              {/* Curso / Graduação */}
              <div className="space-y-1">
                <label htmlFor="filter-curso" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Curso / Graduação</label>
                {uniqueCursos && uniqueCursos.length > 0 ? (
                  <select
                    id="filter-curso"
                    value={filters.curso}
                    onChange={(e) => setFilters(prev => ({ ...prev, curso: e.target.value }))}
                    className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                  >
                    <option value="">Todos os Cursos</option>
                    {uniqueCursos.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="filter-curso"
                    placeholder="Filtrar por nome do curso..."
                    value={filters.curso}
                    onChange={(e) => setFilters(prev => ({ ...prev, curso: e.target.value }))}
                    className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 h-9"
                  />
                )}
              </div>

              {/* Status de Matrícula */}
              <div className="space-y-1">
                <label htmlFor="filter-status" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Status da Matrícula</label>
                <select
                  id="filter-status"
                  value={filters.enrolment_status}
                  onChange={(e) => setFilters(prev => ({ ...prev, enrolment_status: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos os Status</option>
                  <option value="Ativo">Ativo / Matriculado</option>
                  <option value="Suspenso">Suspenso / Trancado</option>
                  <option value="Cancelado">Cancelado / Desvinculado</option>
                </select>
              </div>

              {/* Acesso */}
              <div className="space-y-1">
                <label htmlFor="filter-acesso" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Engajamento / Acesso</label>
                <select
                  id="filter-acesso"
                  value={filters.lastaccess}
                  onChange={(e) => setFilters(prev => ({ ...prev, lastaccess: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos os Alunos</option>
                  <option value="sem_acesso">Nunca Acessaram</option>
                  <option value="com_acesso">Já Acessaram</option>
                </select>
              </div>

              {/* Progresso na Fase 01 */}
              <div className="space-y-1">
                <label htmlFor="filter-progresso-fase1" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Progresso na Fase 01</label>
                <select
                  id="filter-progresso-fase1"
                  value={filters.progresso_fase1}
                  onChange={(e) => setFilters(prev => ({ ...prev, progresso_fase1: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos</option>
                  <option value="abaixo_100">Abaixo de 100% (&lt; 100%)</option>
                  <option value="zero">Zerado (0%)</option>
                  <option value="concluido">Concluído (100%)</option>
                </select>
              </div>

              {/* Progresso na Fase 02 */}
              <div className="space-y-1">
                <label htmlFor="filter-progresso-fase2" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Progresso na Fase 02</label>
                <select
                  id="filter-progresso-fase2"
                  value={filters.progresso_fase2}
                  onChange={(e) => setFilters(prev => ({ ...prev, progresso_fase2: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos</option>
                  <option value="abaixo_88">Abaixo de 88% (&lt; 88%)</option>
                  <option value="concluido">88% ou mais (&ge; 88%)</option>
                </select>
              </div>

              {/* Progresso na Fase 03 */}
              <div className="space-y-1">
                <label htmlFor="filter-progresso-fase3" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Progresso na Fase 03</label>
                <select
                  id="filter-progresso-fase3"
                  value={filters.progresso_fase3}
                  onChange={(e) => setFilters(prev => ({ ...prev, progresso_fase3: e.target.value }))}
                  className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                >
                  <option value="">Todos</option>
                  <option value="abaixo_100">Abaixo de 100% (&lt; 100%)</option>
                  <option value="concluido">Concluído (100%)</option>
                </select>
              </div>

              {isEad && (
                <>
                  {/* Tipo de Turma (EaD) */}
                  <div className="space-y-1">
                    <label htmlFor="filter-tipo-turma" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Tipo de Turma</label>
                    <select
                      id="filter-tipo-turma"
                      value={filters.tipo_turma}
                      onChange={(e) => setFilters(prev => ({ ...prev, tipo_turma: e.target.value }))}
                      className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                    >
                      <option value="">Todas (Regulares e Especiais)</option>
                      <option value="regular">Regulares</option>
                      <option value="especial">Especiais</option>
                    </select>
                  </div>

                  {/* Unidades Temáticas (EaD) */}
                  <div className="space-y-1">
                    <label htmlFor="filter-uts" className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">Unidades Temáticas</label>
                    <select
                      id="filter-uts"
                      value={filters.unidades_tematicas}
                      onChange={(e) => setFilters(prev => ({ ...prev, unidades_tematicas: e.target.value }))}
                      className="w-full text-xs rounded-lg border border-gray-2 bg-gray-50 p-2 text-gray-8 focus:outline-none focus:border-green-brand"
                    >
                      <option value="">Todas</option>
                      <option value="0">Sem Unid. Temática (0)</option>
                      <option value="8">8 Unidades</option>
                      <option value="10">10 Unidades</option>
                      <option value="12">12 Unidades</option>
                    </select>
                  </div>

                  {/* Pendência de VA (EaD) */}
                  <fieldset className="space-y-1.5">
                    <legend className="text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">
                      Pendência de VA
                    </legend>
                    <div className="rounded-xl border border-gray-2 bg-gray-50/70 p-3 space-y-2">
                      {VA_PENDENCY_OPTIONS.map((opt) => {
                        const checked = filters.pendencia_va.includes(opt.value)
                        return (
                          <label
                            key={opt.value}
                            className="flex items-center gap-2.5 text-xs cursor-pointer select-none group"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleVaPendency(opt.value)}
                              className="w-4 h-4 rounded border-gray-3 accent-navy focus:ring-2 focus:ring-green-brand/40 cursor-pointer"
                            />
                            <span
                              className={
                                checked
                                  ? "font-semibold text-navy"
                                  : "font-medium text-gray-7 group-hover:text-navy"
                              }
                            >
                              {opt.label}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>
                </>
              )}

              {/* Botões do Popover */}
              <div className="pt-2 flex items-center justify-between border-t border-gray-1 gap-2">
                <Button
                  variant="ghost"
                  onClick={handleClear}
                  className="text-xs text-gray-5 hover:text-red-500 font-bold h-9 px-3"
                >
                  <RotateCcw className="w-3 h-3 mr-1" /> Limpar
                </Button>
                <Button
                  onClick={handleApply}
                  className="bg-navy hover:bg-navy-light text-white text-xs font-bold h-9 px-4 rounded-lg"
                >
                  Aplicar
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Botão Externo de Limpar Filtros */}
        <Button
          type="button"
          variant="outline"
          onClick={handleClear}
          disabled={isPending || !hasAnyActiveFilter}
          title="Limpar busca e filtros aplicados"
          className={`h-10 px-3 text-xs font-semibold rounded-lg border-gray-2 gap-1.5 ${
            hasAnyActiveFilter
              ? "text-rose-600 border-rose-200 bg-rose-50/40 hover:bg-rose-50 hover:text-rose-700"
              : "text-gray-4"
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Limpar filtros</span>
        </Button>
      </div>
    </div>
  )
}
