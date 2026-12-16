import { auth } from "@/auth"
import { TopbarBreadcrumbs } from "./TopbarBreadcrumbs"
import { TopbarSystemTabs } from "./TopbarSystemTabs"
import { TopbarUserMenu } from "./TopbarUserMenu"
import { MobileMenuButton } from "./MobileMenuButton"
import { ThemeQuickToggle } from "./ThemeToggle"
import { getSsoPortalUrl } from "@/lib/sso-config"
import { getAuthorizedTedApps } from "@/lib/ted-apps"

export async function Topbar() {
  const ssoPortalUrl = getSsoPortalUrl()
  let session: any = null
  try {
    session = await auth()
  } catch (error) {
    console.error("[Topbar] Erro ao recuperar sessão:", error)
  }

  const rawName = typeof session?.user?.name === "string" ? session.user.name.trim() : ""
  const initials = rawName
    ? rawName
        .split(/\s+/)
        .filter(Boolean)
        .map((n: string) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "NX"

  const userGroup = Array.isArray(session?.user?.groups) && session.user.groups.length > 0
    ? String(session.user.groups[0])
    : "Usuário"

  const safeSession = session?.user
    ? {
        user: {
          name: rawName || "Usuário",
          email: typeof session.user.email === "string" ? session.user.email : "",
        },
      }
    : null

  const tedApps = safeSession
    ? await getAuthorizedTedApps({
        email: session?.user?.email,
        ssoSessionId: session?.user?.ssoSessionId,
      })
    : []

  return (
    <header className="h-16 shrink-0 bg-white dark:bg-card border-b border-slate-200/80 dark:border-border flex items-center justify-between px-4 md:px-6 shadow-2xs select-none z-20">
      <div className="flex items-center gap-3 md:gap-4 min-w-0">
        <MobileMenuButton />
        <TopbarBreadcrumbs />
      </div>

      <div className="flex items-center gap-2.5 md:gap-3.5 h-full shrink-0">
        {safeSession && (
          <>
            <TopbarSystemTabs apps={tedApps} />
            {tedApps.length > 0 && (
              <div aria-hidden="true" className="hidden md:block h-6 w-px bg-slate-200/80 dark:bg-border" />
            )}
          </>
        )}
        <ThemeQuickToggle />
        {safeSession && (
          <TopbarUserMenu
            session={safeSession}
            initials={initials || "NX"}
            userGroup={userGroup}
            ssoPortalUrl={ssoPortalUrl}
            tedApps={tedApps}
          />
        )}
      </div>
    </header>
  )
}

