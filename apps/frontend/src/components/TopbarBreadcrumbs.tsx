"use client"

import { usePathname } from "next/navigation"
import { ChevronRight } from "lucide-react"

export function TopbarBreadcrumbs() {
  const pathname = usePathname()

  const getBreadcrumbs = () => {
    if (!pathname || pathname === "/" || pathname === "/login") {
      return (
        <ol className="flex items-center gap-2 list-none m-0 p-0">
          <li className="text-[#5F6775] dark:text-slate-400 font-medium">Dashboard</li>
          <li aria-hidden="true">
            <ChevronRight className="w-3 h-3 text-[#5F6775] dark:text-slate-400 shrink-0" />
          </li>
          <li className="text-gray-900 dark:text-slate-100 font-bold" aria-current="page">
            Início
          </li>
        </ol>
      )
    }

    const segments = pathname.split("/").filter(Boolean)

    // Custom mapping for friendly Portuguese names
    const segmentMap: Record<string, string> = {
      relatorios: "AVA Reports",
      consolidado: "Consolidado",
      ead: "EaD",
      eefn: "EEFN",
      raizes: "Raízes",
      uni: "UNI",
      uniego: "UNIEGO",
      admin: "Administração",
      users: "Usuários",
      groups: "Grupos",
      logs: "Logs de Auditoria",
      scheduling: "Agendamentos",
      locals: "Polos",
      slots: "Datas e Vagas",
      backoffice: "Backoffice",
      academic: "Acadêmico",
      notas: "Integração de Notas",
      florence: "Florence",
      tutoria: "Tutoria",
      kanban: "Atendimentos Kanban",
      teologia: "Teologia",
    }

    return (
      <ol className="flex items-center gap-2 list-none m-0 p-0 flex-wrap">
        {segments.map((seg, index) => {
          const friendlyName = segmentMap[seg] || seg.charAt(0).toUpperCase() + seg.slice(1)
          const isLast = index === segments.length - 1

          return (
            <li key={`${seg}-${index}`} className="flex items-center gap-2">
              {index > 0 && (
                <ChevronRight
                  aria-hidden="true"
                  className="w-3 h-3 text-[#5F6775] dark:text-slate-400 shrink-0"
                />
              )}
              <span
                className={
                  isLast
                    ? "text-gray-900 dark:text-slate-100 font-bold"
                    : "text-[#5F6775] dark:text-slate-400 font-medium"
                }
                {...(isLast ? { "aria-current": "page" as const } : {})}
              >
                {friendlyName}
              </span>
            </li>
          )
        })}
      </ol>
    )
  }

  return (
    <nav
      aria-label="Breadcrumb"
      className="text-[#5F6775] dark:text-slate-400 font-medium text-sm flex items-center gap-2 select-none"
    >
      {getBreadcrumbs()}
    </nav>
  )
}
