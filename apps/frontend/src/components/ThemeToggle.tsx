"use client"

import { Monitor, Moon, Sun } from "lucide-react"
import { useTheme } from "./ThemeProvider"
import type { ThemePreference } from "@/lib/theme-utils"

export function ThemeQuickToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, mounted, toggleTheme } = useTheme()

  if (!mounted) {
    return (
      <button
        type="button"
        disabled
        aria-hidden="true"
        className={`w-9 h-9 rounded-xl inline-flex items-center justify-center border border-slate-200/80 dark:border-border bg-slate-50/80 dark:bg-secondary/60 text-slate-400 transition-colors ${className}`}
      >
        <Sun className="w-4 h-4 opacity-0" aria-hidden="true" />
      </button>
    )
  }

  const isDark = resolvedTheme === "dark"
  const label = isDark
    ? "Alternar para modo claro"
    : "Alternar para modo escuro"

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center border border-slate-200/80 dark:border-border bg-slate-50/80 hover:bg-slate-100 dark:bg-secondary/70 dark:hover:bg-accent text-slate-600 dark:text-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-brand ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
      )}
    </button>
  )
}

const THEME_OPTIONS: {
  value: ThemePreference
  label: string
  Icon: typeof Monitor
}[] = [
  { value: "system", label: "Sistema", Icon: Monitor },
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
]

export function ThemeMenuSelector() {
  const { preference, systemTheme, mounted, setTheme } = useTheme()
  const systemLabel = systemTheme === "dark" ? "Escuro" : "Claro"

  return (
    <div className="px-2 py-1.5 space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
          Aparência
        </span>
        {mounted && preference === "system" && (
          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Sistema ({systemLabel})
          </span>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label="Aparência do sistema"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-secondary border border-slate-200/80 dark:border-border"
      >
        {THEME_OPTIONS.map(({ value, label, Icon }) => {
          const isSelected = mounted && preference === value
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setTheme(value)}
              className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-green-brand ${
                isSelected
                  ? "bg-white dark:bg-card text-navy dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-white/10"
                  : "text-slate-500 dark:text-slate-400 hover:text-navy dark:hover:text-white"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
