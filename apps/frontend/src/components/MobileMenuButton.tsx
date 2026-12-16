"use client"

import { Menu } from "lucide-react"

export function MobileMenuButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("nexus:toggle-mobile-sidebar"))}
      aria-label="Abrir menu de navegação"
      className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-navy dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
    >
      <Menu className="w-5 h-5" />
    </button>
  )
}
