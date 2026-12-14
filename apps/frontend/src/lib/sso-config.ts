export interface AuthentikConfig {
  enabled: boolean
  clientId: string
  clientSecret: string
  issuer: string
}

export function normalizeIssuerUrl(raw?: string | null): string {
  const clean = (raw || "").trim()
  if (!clean) return ""
  if (clean.includes("/application/o/")) {
    return clean.endsWith("/") ? clean : `${clean}/`
  }
  return clean.replace(/\/+$/, "")
}

export function getAuthentikConfig(): AuthentikConfig {
  const clientId = (process.env.AUTH_AUTHENTIK_ID || "").trim()
  const clientSecret = (process.env.AUTH_AUTHENTIK_SECRET || "").trim()
  const issuer = normalizeIssuerUrl(process.env.AUTH_AUTHENTIK_ISSUER)

  return {
    enabled: Boolean(clientId && clientSecret && issuer),
    clientId,
    clientSecret,
    issuer,
  }
}

export function isAuthentikEnabled(): boolean {
  return getAuthentikConfig().enabled
}

export function getAuthentikOrigin(): string | null {
  const candidates = [
    process.env.AUTH_AUTHENTIK_ISSUER,
    process.env.NEXT_PUBLIC_SSO_PORTAL_URL,
  ]
  for (const candidate of candidates) {
    const clean = (candidate || "").trim()
    if (!clean) continue
    try {
      return new URL(clean).origin
    } catch {
      // Ignora URL malformada
    }
  }
  return null
}

export function getSsoPortalUrl(): string | null {
  const explicit = (process.env.NEXT_PUBLIC_SSO_PORTAL_URL || "").trim()
  if (explicit) return explicit

  const { enabled, issuer } = getAuthentikConfig()
  if (!enabled || !issuer) return null

  try {
    return `${new URL(issuer).origin}/if/user/#/library`
  } catch {
    return null
  }
}
