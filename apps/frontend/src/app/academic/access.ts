import { redirect } from "next/navigation"
import { getSidebarModules } from "@/app/actions/system"

/**
 * Checks whether the resolved module list grants access to the Academic module.
 */
export function hasAcademicModuleAccess(modules: any[]): boolean {
  return (Array.isArray(modules) ? modules : []).some(
    (m: any) =>
      m?.slug === "academic" ||
      m?.code === "academic" ||
      m?.name === "Acadêmico"
  )
}

/**
 * Server guard shared across Academic routes.
 */
export async function requireAcademicAccess(session: any): Promise<void> {
  if (!session?.user) {
    redirect("/login")
  }

  const isSuperAdmin = !!(session.user as any)?.isSuperAdmin
  if (isSuperAdmin) return

  const modules = await getSidebarModules().catch(() => [])
  if (!hasAcademicModuleAccess(modules)) {
    redirect("/")
  }
}
