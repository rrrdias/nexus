"use client"

import { useState, useRef, useEffect } from "react"
import { logoutAction } from "@/app/actions/auth"
import { LogOut, ShieldCheck, ChevronDown, LayoutGrid, ArrowUpRight } from "lucide-react"
import type { TedSystemTab } from "@/lib/ted-apps"
import { ThemeMenuSelector } from "./ThemeToggle"

interface TopbarUserMenuProps {
  session: any
  initials: string
  userGroup: string
  ssoPortalUrl?: string | null
  tedApps?: TedSystemTab[]
}

export function TopbarUserMenu({ session, initials, userGroup, ssoPortalUrl, tedApps = [] }: TopbarUserMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const userName = session?.user?.name || "Usuário"
  const userEmail = session?.user?.email || ""

  // Fecha o menu ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [isOpen])

  // Fecha ao pressionar ESC
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown)
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [isOpen])

  return (
    <div className="relative select-none" ref={menuRef}>
      {/* Botão de Trigger no Topo */}
      <button 
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className={`flex items-center gap-3 p-1.5 pr-3 rounded-xl transition-all duration-200 border focus:outline-none cursor-pointer group ${
          isOpen 
            ? "bg-slate-100 dark:bg-secondary border-slate-300 dark:border-border shadow-2xs" 
            : "border-transparent hover:bg-slate-100/80 dark:hover:bg-secondary/70 hover:border-slate-200/80 dark:hover:border-border"
        }`}
        title={`${userName} (${userGroup})`}
      >
        {/* Avatar com Badge de Iniciais */}
        <div className="w-9 h-9 rounded-full bg-green-brand text-navy flex items-center justify-center font-black text-xs shadow-xs border border-green-brand/30 shrink-0 group-hover:scale-105 transition-transform">
          {initials}
        </div>

        {/* Nome e Função em Destaque */}
        <div className="flex flex-col text-left overflow-hidden">
          <span className="text-xs font-extrabold text-navy dark:text-slate-100 truncate max-w-[170px] leading-tight" title={userName}>
            {userName}
          </span>
          <span className="text-[10px] font-bold text-green-dark dark:text-green-brand uppercase tracking-wider truncate max-w-[170px] mt-0.5">
            {userGroup}
          </span>
        </div>

        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 group-hover:text-navy dark:group-hover:text-white transition-transform duration-200 shrink-0 ml-0.5 ${
          isOpen ? "rotate-180 text-navy dark:text-white" : ""
        }`} />
      </button>

      {/* Popover / Dropdown Menu Customizado */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-popover border border-slate-200 dark:border-border shadow-2xl rounded-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
          
          {/* Header do Menu */}
          <div className="p-3 bg-slate-50/80 dark:bg-muted/60 rounded-xl border border-slate-100 dark:border-border space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-navy dark:bg-green-brand text-white dark:text-navy flex items-center justify-center font-bold text-[10px] shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black text-navy dark:text-slate-100 truncate" title={userName}>
                  {userName}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate" title={userEmail}>
                  {userEmail}
                </div>
              </div>
            </div>

            <div className="pt-1.5 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-green-100/70 dark:bg-emerald-500/15 border border-green-200 dark:border-emerald-400/30 text-green-800 dark:text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3 h-3 text-green-700 dark:text-emerald-300 shrink-0" />
                <span className="truncate">{userGroup}</span>
              </span>
            </div>
          </div>

          <div className="my-1.5 border-t border-slate-100 dark:border-border" />

          <ThemeMenuSelector />

          <div className="my-1.5 border-t border-slate-100 dark:border-border" />

          {tedApps.length > 0 && (
            <div className="md:hidden mb-1">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Trocar de Sistema
              </div>
              {tedApps.map((app) => (
                <a
                  key={app.id}
                  href={app.launchUrl}
                  referrerPolicy="origin"
                  onClick={() => setIsOpen(false)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-bold text-navy dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-accent rounded-xl transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: app.accentColor }}
                    />
                    <span className="truncate">{app.name}</span>
                  </span>
                  <ArrowUpRight aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              ))}
              <div className="my-1.5 border-t border-slate-100 dark:border-border" />
            </div>
          )}

          {ssoPortalUrl && (
            <a
              href={ssoPortalUrl}
              onClick={() => setIsOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-navy dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-accent rounded-xl transition-colors"
            >
              <LayoutGrid className="w-4 h-4 text-[#5E35B1] dark:text-violet-300" />
              <span>Portal de Sistemas</span>
            </a>
          )}

          {/* Botão Sair */}
          <button
            type="button"
            onClick={async () => {
              setIsOpen(false)
              await logoutAction()
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 rounded-xl cursor-pointer transition-colors text-left focus:outline-none"
          >
            <LogOut className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
            <span>Sair do sistema</span>
          </button>
        </div>
      )}
    </div>
  )
}
