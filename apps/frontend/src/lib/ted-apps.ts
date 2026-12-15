import { getAuthentikConfig } from "@/lib/sso-config"

export interface TedSystemTab {
  id: string
  slug: string
  name: string
  description?: string
  launchUrl: string
  icon: string
  accentColor: string
}

const CACHE_TTL_MS = 30 * 1000
const MAX_CACHE_ENTRIES = 500
const userAppsCache = new Map<string, { apps: TedSystemTab[]; expiresAt: number }>()

function sanitizeAccentColor(raw: unknown): string {
  if (typeof raw === "string" && /^#[0-9a-fA-F]{3,8}$/.test(raw.trim())) {
    return raw.trim()
  }
  return "#10b981"
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false
  const trimmed = raw.trim()
  return trimmed.startsWith("https://") || trimmed.startsWith("http://")
}

export async function getAuthorizedTedApps(input: {
  email?: string | null
  ssoSessionId?: string | null
}): Promise<TedSystemTab[]> {
  const config = getAuthentikConfig()
  const email = (input.email || "").trim().toLowerCase()
  const sid = (input.ssoSessionId || "").trim()

  if (!config.enabled || (!email && !sid)) {
    return []
  }

  const cacheKey = `${sid}|${email}`
  const now = Date.now()
  const cached = userAppsCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return cached.apps
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2500)

  try {
    const issuerUrl = new URL(config.issuer)
    const internalRaw = (process.env.AUTH_AUTHENTIK_INTERNAL_URL || "").trim()
    const baseOrigin = internalRaw ? new URL(internalRaw).origin : issuerUrl.origin
    const basePath = issuerUrl.pathname.replace(/\/+$/, "")
    const endpoint = `${baseOrigin}${basePath}/api/portal/user-apps`

    const basicCreds = btoa(
      `${encodeURIComponent(config.clientId).replace(/%20/g, "+")}:${encodeURIComponent(config.clientSecret).replace(/%20/g, "+")}`,
    )

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${basicCreds}`,
        "X-Forwarded-Host": issuerUrl.host,
        "X-Forwarded-Proto": issuerUrl.protocol.replace(":", ""),
      },
      body: JSON.stringify({
        ...(sid ? { sid } : {}),
        ...(email ? { email } : {}),
        excludeCurrent: true,
      }),
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) {
      return []
    }

    const data = await res.json().catch(() => null)
    const rawApps = Array.isArray(data?.apps) ? data.apps : []
    const apps: TedSystemTab[] = rawApps
      .filter(
        (item: any) =>
          item &&
          typeof item.name === "string" &&
          item.name.trim().length > 0 &&
          isSafeHttpUrl(item.launchUrl),
      )
      .map((item: any) => ({
        id: String(item.id || item.slug || item.name),
        slug: String(item.slug || ""),
        name: String(item.name).trim(),
        description: typeof item.description === "string" ? item.description : "",
        launchUrl: String(item.launchUrl).trim(),
        icon: typeof item.icon === "string" ? item.icon : "default",
        accentColor: sanitizeAccentColor(item.accentColor),
      }))

    if (userAppsCache.size >= MAX_CACHE_ENTRIES) {
      userAppsCache.clear()
    }
    userAppsCache.set(cacheKey, { apps, expiresAt: now + CACHE_TTL_MS })

    return apps
  } catch {
    return []
  } finally {
    clearTimeout(timeout)
  }
}
