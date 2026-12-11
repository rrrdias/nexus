"use client"

import React, { useState, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { 
  concludeBooking, 
  markAbsentBooking, 
  cancelBooking, 
  getBookings
} from "@/app/actions/scheduling"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { 
  Calendar, 
  Clock, 
  MapPin, 
  Search, 
  UserCheck, 
  UserX, 
  FileSpreadsheet, 
  RefreshCw, 
  User, 
  BookOpen, 
  Trash2,
  ChevronLeft,
  ChevronRight,
  Printer,
  X
} from "lucide-react"
import { AttendanceListDialog } from "./AttendanceListDialog"
import { getExamEndTime } from "@/lib/scheduling-utils"

export function SchedulingDashboard({ 
  locals, 
  initialBookings,
  availablePeriods = ["2026-2", "2026-1", "2025-2"],
  defaultPeriod = "2026-2"
}: { 
  locals: any[], 
  initialBookings: any,
  availablePeriods?: string[],
  defaultPeriod?: string
}) {
  const searchParams = useSearchParams()

  // Filter States
  const [matricula, setMatricula] = useState(searchParams.get("matricula") || "")
  const [localId, setLocalId] = useState(searchParams.get("localId") || "all")
  const [periodo, setPeriodo] = useState(searchParams.get("periodo") || defaultPeriod)
  const [dataFiltro, setDataFiltro] = useState(searchParams.get("data") || "")
  const [status, setStatus] = useState(searchParams.get("status") || "all")
  const [page, setPage] = useState(parseInt(searchParams.get("page") || "1"))

  // Dynamic Metrics (calculated on screen data or can be enriched)
  const [bookingsData, setBookingsData] = useState(initialBookings.data || [])
  const [meta, setMeta] = useState({
    total_records: initialBookings.total_records || 0,
    total_pages: initialBookings.total_pages || 1,
    page: initialBookings.page || 1,
    size: initialBookings.size || 15,
    counts: initialBookings.counts || { presente: 0, ausente: 0, cancelado: 0 }
  })
  
  // Loading & Alert state
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | null }>({ message: "", type: null })

  // Attendance list modal state
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false)

  // Confirm dialog state
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    actionType: "presence" | "absence" | "cancel" | null;
    bookingId: string;
    currentStatus?: string;
  }>({
    isOpen: false,
    title: "",
    description: "",
    actionType: null,
    bookingId: "",
  })

  // Auto trigger alerts
  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type })
    setTimeout(() => setToast({ message: "", type: null }), 4000)
  }

  // Fetch updated data from API
  const refreshData = async (
    targetPage?: number,
    overrideFilters?: {
      matricula?: string
      localId?: string
      periodo?: string
      dataFiltro?: string
      status?: string
    },
  ) => {
    const activePage = targetPage ?? page
    const activeMatricula = overrideFilters?.matricula ?? matricula
    const activeLocalId = overrideFilters?.localId ?? localId
    const activePeriodo = overrideFilters?.periodo ?? periodo
    const activeData = overrideFilters?.dataFiltro ?? dataFiltro
    const activeStatus = overrideFilters?.status ?? status

    setLoading(true)
    try {
      const filters: any = { page: activePage, size: 15 }
      if (activeMatricula) filters.matricula = activeMatricula
      if (activeLocalId !== "all") filters.localId = activeLocalId
      if (activePeriodo) filters.periodo = activePeriodo
      if (activeData) filters.data = activeData
      if (activeStatus !== "all") filters.status = activeStatus

      const result = await getBookings(filters)
      if (result) {
        setBookingsData(Array.isArray(result.data) ? result.data : [])
        setMeta({
          total_records: result.total_records ?? 0,
          total_pages: result.total_pages ?? 1,
          page: result.page ?? activePage,
          size: result.size ?? 15,
          counts: result.counts || { presente: 0, ausente: 0, cancelado: 0 }
        })
      }
    } catch (err: any) {
      showToast("Falha ao buscar agendamentos.", "error")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshData(page)
  }, [page])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (page !== 1) {
      setPage(1)
    } else {
      refreshData(1)
    }
  }

  const handleClearFilters = () => {
    setMatricula("")
    setLocalId("all")
    setPeriodo(defaultPeriod)
    setDataFiltro("")
    setStatus("all")
    if (page !== 1) {
      setPage(1)
    }
    refreshData(1, {
      matricula: "",
      localId: "all",
      periodo: defaultPeriod,
      dataFiltro: "",
      status: "all",
    })
  }

  // Attendance actions
  const handleTogglePresence = (id: string, currentStatus: string) => {
    if (currentStatus === "presente") {
      showToast("Este agendamento já está concluído.", "error")
      return
    }
    setConfirmConfig({
      isOpen: true,
      title: "Confirmar Presença",
      description: "Deseja confirmar a presença deste aluno? Esta ação registrará a presença do estudante e atualizará o status do agendamento.",
      actionType: "presence",
      bookingId: id,
      currentStatus
    })
  }

  const handleToggleAbsence = (id: string, currentStatus: string) => {
    if (currentStatus === "ausente") {
      showToast("Este agendamento já está marcado como ausente.", "error")
      return
    }
    setConfirmConfig({
      isOpen: true,
      title: "Registrar Falta",
      description: "Deseja marcar falta para este aluno? Esta ação registrará a ausência do estudante e atualizará o status do agendamento.",
      actionType: "absence",
      bookingId: id,
      currentStatus
    })
  }

  const handleCancelBooking = (id: string) => {
    setConfirmConfig({
      isOpen: true,
      title: "Cancelar Agendamento",
      description: "ATENÇÃO: Deseja realmente CANCELAR este agendamento? Esta ação irá liberar as vagas ocupadas de volta ao sistema e é irreversível.",
      actionType: "cancel",
      bookingId: id
    })
  }

  const handleConfirmAction = async () => {
    const { actionType, bookingId } = confirmConfig
    setConfirmConfig(prev => ({ ...prev, isOpen: false }))
    
    if (!bookingId || !actionType) return

    setLoading(true)
    try {
      if (actionType === "presence") {
        const res = await concludeBooking(bookingId)
        if (res.success) {
          showToast("Presença registrada com sucesso!", "success")
          refreshData()
        } else {
          showToast(res.error || "Erro ao registrar presença.", "error")
        }
      } else if (actionType === "absence") {
        const res = await markAbsentBooking(bookingId)
        if (res.success) {
          showToast("Falta registrada com sucesso!", "success")
          refreshData()
        } else {
          showToast(res.error || "Erro ao registrar falta.", "error")
        }
      } else if (actionType === "cancel") {
        const res = await cancelBooking(bookingId)
        if (res.success) {
          showToast("Agendamento cancelado e vagas liberadas com sucesso!", "success")
          refreshData()
        } else {
          showToast(res.error || "Erro ao cancelar agendamento.", "error")
        }
      }
    } catch (err: any) {
      showToast(err.message || "Ocorreu um erro ao processar a ação.", "error")
    } finally {
      setLoading(false)
    }
  }

  // Calculate quick metrics from full filtered dataset
  const totalBookings = meta.total_records
  const totalPresent = meta.counts.presente
  const totalAbsent = meta.counts.ausente
  const totalCancelled = meta.counts.cancelado

  const handleExportCSV = () => {
    const filters: any = {}
    if (matricula) filters.matricula = matricula
    if (localId !== "all") filters.localId = localId
    if (periodo) filters.periodo = periodo
    if (dataFiltro) filters.data = dataFiltro
    if (status !== "all") filters.status = status

    const params = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => params.append(k, String(v)))
    
    window.open(`/nexus/api/scheduling/export?${params.toString()}`)
  }

  return (
    <div className="space-y-6 relative">
      {/* Toast Alert Banner */}
      {toast.type && (
        <div className={`fixed top-4 right-4 z-[9999] p-4 rounded-xl shadow-lg border text-white transition-all flex items-center gap-3 ${
          toast.type === "success" ? "bg-green-dark border-green-brand" : "bg-[#E53935] border-[#D32F2F]"
        }`}>
          <span className="font-semibold text-sm">{toast.message}</span>
        </div>
      )}

      {/* Header and Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy tracking-tight">Painel de Agendamentos</h1>
          <p className="text-sm text-[#5F6775] mt-1">Gerenciamento administrativo, controle de presença e alocação de salas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button 
            onClick={handleExportCSV}
            variant="outline" 
            className="border-gray-300 hover:bg-gray-50 text-navy gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 text-green-dark" /> Exportar
          </Button>

          <Button 
            onClick={() => setIsAttendanceModalOpen(true)}
            variant="outline" 
            className="border-gray-300 hover:bg-gray-50 text-navy gap-2"
          >
            <Printer className="w-4 h-4 text-navy" /> Lista de Presença
          </Button>
        </div>
      </div>

      {/* Metrics Quick Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border-gray-200 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#9AA0AC] uppercase tracking-wider">Total Agendados</p>
              <h3 className="text-2xl font-extrabold text-navy mt-1">{totalBookings}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-navy/10 text-navy flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        
        <Card className="bg-white border-gray-200 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#9AA0AC] uppercase tracking-wider">Confirmados Presente</p>
              <h3 className="text-2xl font-extrabold text-blue mt-1">
                {totalPresent}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue/10 text-blue flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-gray-200 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#9AA0AC] uppercase tracking-wider">Ausentes (Falta)</p>
              <h3 className="text-2xl font-extrabold text-amber mt-1">
                {totalAbsent}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber/10 text-amber flex items-center justify-center">
              <UserX className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-gray-200 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#9AA0AC] uppercase tracking-wider">Cancelados</p>
              <h3 className="text-2xl font-extrabold text-red mt-1">
                {totalCancelled}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-red/10 text-red flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Modern Filter Card */}
      <Card className="bg-white border-gray-200 shadow-sm">
        <CardContent className="p-5">
          <form onSubmit={handleSearch} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Matricula Input */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold text-navy uppercase">Matrícula</Label>
                <div className="relative">
                  <Input 
                    placeholder="Filtrar por Matrícula" 
                    value={matricula}
                    onChange={(e) => setMatricula(e.target.value)}
                    className="pl-8 text-xs border-gray-300 focus:border-navy"
                  />
                  <Search className="w-3.5 h-3.5 text-[#9AA0AC] absolute left-2.5 top-3" />
                </div>
              </div>

              {/* Campus Select */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold text-navy uppercase">Campus / Polo</Label>
                <select 
                  className="w-full text-xs border border-gray-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-1 focus:ring-navy"
                  value={localId}
                  onChange={(e) => setLocalId(e.target.value)}
                >
                  <option value="all">Todos os Polos</option>
                  {locals.map((l: any) => (
                    <option key={l.id} value={l.id}>{l.nome}</option>
                  ))}
                </select>
              </div>

              {/* Periodo Select */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold text-navy uppercase">Período Semestre</Label>
                <select 
                  className="w-full text-xs border border-gray-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-1 focus:ring-navy"
                  value={periodo}
                  onChange={(e) => setPeriodo(e.target.value)}
                >
                  {availablePeriods.map((p) => (
                    <option key={p} value={p}>
                      {p.includes("-") ? p.replace("-", "/") : p}
                    </option>
                  ))}
                </select>
              </div>

              {/* Date Filter */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold text-navy uppercase">Data da Prova</Label>
                <Input 
                  type="date"
                  value={dataFiltro}
                  onChange={(e) => setDataFiltro(e.target.value)}
                  className="text-xs border-gray-300 focus:border-navy"
                />
              </div>

              {/* Status Select */}
              <div className="space-y-1.5">
                <Label className="text-[10px] font-bold text-navy uppercase">Status</Label>
                <select 
                  className="w-full text-xs border border-gray-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-1 focus:ring-navy"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="all">Todos</option>
                  <option value="ativo">Ativo</option>
                  <option value="presente">Presente</option>
                  <option value="ausente">Ausente</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </div>
            </div>

            {/* Filter actions */}
            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <Button 
                type="button" 
                variant="ghost" 
                onClick={handleClearFilters}
                className="text-xs text-[#5F6775] hover:bg-gray-50"
              >
                Limpar Filtros
              </Button>
              <Button 
                type="submit" 
                className="bg-navy hover:bg-navy-light text-white text-xs gap-1.5"
              >
                <Search className="w-3.5 h-3.5" /> Filtrar Resultados
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Bookings Table Listing */}
      <Card className="bg-white border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full text-sm">
            <TableHeader>
              <TableRow className="bg-[#F4F5F7] border-b border-gray-200">
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-left">Estudante</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-left hidden md:table-cell">Polo / Campus</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-left">Data Prova</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-left">Horário</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-left hidden lg:table-cell">Disciplinas Agendadas</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-center">Presença</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-center">Falta</TableHead>
                <TableHead className="px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-gray-100">
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-[#5F6775] italic">
                    <div className="inline-flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" /> Carregando agendamentos...
                    </div>
                  </TableCell>
                </TableRow>
              ) : bookingsData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-[#5F6775] italic">Nenhum agendamento ativo ou filtrado encontrado.</TableCell>
                </TableRow>
              ) : (
                bookingsData.map((row: any) => {
                  const disciplineList = row.descricao.split(";")
                  const totalDisciplines = disciplineList.length
                  const endTime = getExamEndTime(row.hora, totalDisciplines)

                  return (
                    <TableRow 
                      key={row.id} 
                      className={`transition-colors ${
                        row.status === "ativo" ? "bg-green-3/30 hover:bg-green-3/50" :
                        row.status === "presente" ? "bg-blue-50/20 hover:bg-blue-50/40" :
                        row.status === "ausente" ? "bg-amber-50/25 hover:bg-amber-50/45" :
                        row.status === "cancelado" ? "bg-red-50/20 hover:bg-red-50/40" : 
                        "hover:bg-gray-50"
                      }`}
                    >
                      {/* Name Card */}
                      <TableCell className={`px-5 py-3.5 ${
                        row.status === "ativo" ? "border-l-4 border-l-green-dark" :
                        row.status === "presente" ? "border-l-4 border-l-blue" :
                        row.status === "ausente" ? "border-l-4 border-l-amber" :
                        row.status === "cancelado" ? "border-l-4 border-l-red" : ""
                      }`}>
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-navy text-white flex items-center justify-center font-bold text-xs shrink-0">
                            <User className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-navy text-sm">{row.studentName}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] font-mono text-[#9AA0AC]">{row.matricula}</span>
                              <span className="text-[10px] text-gray-300">|</span>
                              <span className="text-[10px] text-[#9AA0AC]">{row.periodo}</span>
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      {/* Polo */}
                      <TableCell className="px-5 py-3.5 hidden md:table-cell">
                        <div className="flex items-center gap-1.5 text-navy font-medium text-xs">
                          <MapPin className="w-3.5 h-3.5 text-[#9AA0AC]" /> {row.localNome}
                        </div>
                      </TableCell>

                      {/* Date */}
                      <TableCell className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5 text-navy text-xs">
                          <Calendar className="w-3.5 h-3.5 text-[#9AA0AC]" /> 
                          {new Date(row.data).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                        </div>
                      </TableCell>

                      {/* Time */}
                      <TableCell className="px-5 py-3.5">
                        <div className="space-y-0.5 text-left">
                          <p className="font-semibold text-navy text-xs flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#9AA0AC]" /> {row.hora?.slice(0, 5)} - {endTime}
                          </p>
                          <p className="text-[9px] text-[#5F6775]">({totalDisciplines * 30} min total)</p>
                        </div>
                      </TableCell>

                      {/* Disciplines Modal Trigger */}
                      <TableCell className="px-5 py-3.5 hidden lg:table-cell">
                        <Dialog>
                          <DialogTrigger render={<button className="text-left text-xs text-navy hover:text-green-dark font-medium underline flex items-center gap-1 cursor-pointer" />}>
                            <BookOpen className="w-3.5 h-3.5 text-green-dark" /> Visualizar Disciplinas ({totalDisciplines})
                          </DialogTrigger>
                          <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden border border-slate-200/90 shadow-2xl rounded-2xl bg-white">
                            {/* Header Fixo */}
                            <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between bg-white select-none">
                              <div className="flex items-center gap-3.5 pr-8">
                                <div className="w-10 h-10 rounded-xl bg-green-50 border border-green-100 flex items-center justify-center text-green-dark shrink-0 shadow-xs">
                                  <BookOpen className="w-5 h-5 text-green-dark" />
                                </div>
                                <div>
                                  <DialogTitle className="text-lg font-bold text-navy tracking-tight">
                                    Matérias Agendadas
                                  </DialogTitle>
                                  <p className="text-xs text-[#5F6775] mt-0.5 truncate max-w-sm">
                                    {row.studentName} • {totalDisciplines} disciplina(s)
                                  </p>
                                </div>
                              </div>
                            </div>

                            {/* Corpo Rolável */}
                            <div className="px-6 py-5 max-h-[60vh] overflow-y-auto space-y-2.5 [scrollbar-width:thin]">
                              {disciplineList.map((disc: string, i: number) => (
                                <div key={i} className="flex items-center gap-3 p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 text-navy text-xs font-semibold shadow-2xs">
                                  <Badge className="bg-green-dark text-white text-[10px] font-bold h-5 px-2 flex items-center justify-center rounded-md shrink-0">
                                    Prova {i + 1}
                                  </Badge>
                                  <span className="truncate">{disc}</span>
                                </div>
                              ))}
                            </div>

                            {/* Rodapé Fixo */}
                            <div className="px-6 py-3.5 bg-slate-50/90 border-t border-slate-100 flex justify-end select-none">
                              <DialogTrigger render={<Button variant="outline" className="border-slate-200 text-slate-600 hover:bg-slate-100 text-xs h-8 px-4 rounded-xl cursor-pointer" />}>
                                Fechar
                              </DialogTrigger>
                            </div>
                          </DialogContent>
                        </Dialog>
                      </TableCell>

                      {/* Presence Checkbox */}
                      <TableCell className="px-5 py-3.5 text-center">
                        <div className="flex items-center justify-center">
                          <Checkbox
                            checked={row.status === "presente"}
                            disabled={row.status !== "ativo"}
                            onClick={() => handleTogglePresence(row.id, row.status)}
                            className={`w-4 h-4 border-gray-300 focus:ring-blue ${
                              row.status === "presente" ? "text-white bg-blue border-blue" : ""
                            }`}
                          />
                        </div>
                      </TableCell>

                      {/* Absence Checkbox */}
                      <TableCell className="px-5 py-3.5 text-center">
                        <div className="flex items-center justify-center">
                          <Checkbox
                            checked={row.status === "ausente"}
                            disabled={row.status !== "ativo"}
                            onClick={() => handleToggleAbsence(row.id, row.status)}
                            className={`w-4 h-4 border-gray-300 focus:ring-amber ${
                              row.status === "ausente" ? "text-white bg-amber border-amber" : ""
                            }`}
                          />
                        </div>
                      </TableCell>

                      {/* Action Cancel Row */}
                      <TableCell className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Badge 
                            className={`text-[9px] font-bold uppercase py-0.5 px-1.5 ${
                              row.status === "presente" ? "bg-blue hover:bg-blue/80 text-white" :
                              row.status === "ausente" ? "bg-amber hover:bg-amber/80 text-white" :
                              row.status === "cancelado" ? "bg-red hover:bg-red/80 text-white" :
                              "bg-green-dark hover:bg-green-brand text-white"
                            }`}
                          >
                            {row.status === "ativo" ? "Agendado" : row.status}
                          </Badge>
                          {row.status === "ativo" && (
                            <Button
                              onClick={() => handleCancelBooking(row.id)}
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-[#9AA0AC] hover:text-[#E53935]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Dynamic Pagination Bar */}
        {meta.total_pages > 1 && (
          <div className="bg-[#F4F5F7] border-t border-gray-200 px-5 py-3 flex items-center justify-between">
            <p className="text-xs text-[#5F6775]">
              Mostrando página <span className="font-semibold">{meta.page}</span> de <span className="font-semibold">{meta.total_pages}</span> ({meta.total_records} registros total)
            </p>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page <= 1 || loading}
                onClick={() => setPage(meta.page - 1)}
                className="h-8 p-2 border-gray-300 text-navy"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page >= meta.total_pages || loading}
                onClick={() => setPage(meta.page + 1)}
                className="h-8 p-2 border-gray-300 text-navy"
              >
                Próximo <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <AlertDialog 
        open={confirmConfig.isOpen} 
        onOpenChange={(open) => setConfirmConfig(prev => ({ ...prev, isOpen: open }))}
      >
        <AlertDialogContent className="rounded-2xl border-0 shadow-2xl p-6 bg-white max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-extrabold text-navy">
              {confirmConfig.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-gray-4 text-[14px]">
              {confirmConfig.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-8 border-t-0 bg-transparent p-0 m-0 sm:justify-end gap-3 flex-row justify-end">
            <AlertDialogCancel className="border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold rounded-lg h-11 px-6 mt-0 transition-colors">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleConfirmAction}
              className={`font-semibold rounded-lg h-11 px-6 text-white transition-colors ${
                confirmConfig.actionType === "cancel" 
                  ? "bg-[#E53935] hover:bg-[#D32F2F]" 
                  : confirmConfig.actionType === "absence" 
                    ? "bg-[#D97706] hover:bg-[#B45309]" 
                    : "bg-[#2563EB] hover:bg-[#1D4ED8]"
              }`}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AttendanceListDialog
        isOpen={isAttendanceModalOpen}
        onClose={() => setIsAttendanceModalOpen(false)}
        locals={locals}
        availablePeriods={availablePeriods}
        initialLocalId={localId}
        initialDate={dataFiltro}
        initialPeriod={periodo}
      />
    </div>
  )
}
