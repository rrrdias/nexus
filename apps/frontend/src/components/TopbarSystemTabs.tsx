import { ArrowUpRight, BookOpen, GraduationCap, Layers, LayoutGrid } from "lucide-react"
import type { TedSystemTab } from "@/lib/ted-apps"

function SystemTabIcon({ icon, accentColor }: { icon: string; accentColor: string }) {
  const props = {
    className: "w-3.5 h-3.5 shrink-0",
    style: { color: accentColor },
    "aria-hidden": true as const,
  }

  switch (icon) {
    case "catedra":
      return <BookOpen {...props} />
    case "catalog":
      return <GraduationCap {...props} />
    case "nexushub":
      return <Layers {...props} />
    default:
      return <LayoutGrid {...props} />
  }
}

export function TopbarSystemTabs({ apps }: { apps: TedSystemTab[] }) {
  if (!apps || apps.length === 0) {
    return null
  }

  return (
    <nav
      aria-label="Outros sistemas TED"
      className="hidden md:flex items-end self-end h-full pt-3 max-w-[46vw] overflow-x-auto"
    >
      <ul className="flex items-end gap-1.5 h-full">
        {apps.map((app) => (
          <li key={app.id} className="flex items-end h-full">
            <a
              href={app.launchUrl}
              referrerPolicy="origin"
              title={`Acessar ${app.name}`}
              className="group relative inline-flex items-center gap-2 h-11 px-3.5 rounded-t-xl border border-b-0 border-slate-200/90 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-card hover:text-navy dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-[0_-2px_10px_-4px_rgba(15,23,42,0.12)] transition-all duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy dark:focus-visible:outline-green-brand"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-2.5 top-0 h-[2.5px] rounded-b-full opacity-75 group-hover:opacity-100 transition-opacity"
                style={{ backgroundColor: app.accentColor }}
              />
              <SystemTabIcon icon={app.icon} accentColor={app.accentColor} />
              <span className="text-xs font-bold tracking-tight">{app.name}</span>
              <ArrowUpRight
                aria-hidden="true"
                className="w-3 h-3 opacity-45 group-hover:opacity-90 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
              />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
