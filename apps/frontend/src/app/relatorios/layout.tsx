import { ReactNode } from "react"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { getSidebarModules } from "@/app/actions/system"

function hasAvaModuleAccess(modules: any[]): boolean {
  return (Array.isArray(modules) ? modules : []).some(
    (m: any) =>
      m?.slug === "ava" ||
      m?.code === "ava" ||
      m?.name === "AVA Reports"
  )
}

export default async function RelatorioLayout({ children }: { children: ReactNode }) {
  const session = await auth()
  if (!session?.user) {
    redirect("/login")
  }

  const isSuperAdmin = !!(session.user as any)?.isSuperAdmin
  if (!isSuperAdmin) {
    const modules = await getSidebarModules().catch(() => [])
    if (!hasAvaModuleAccess(modules)) {
      redirect("/")
    }
  }

  return <>{children}</>
}

