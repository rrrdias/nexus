import NextAuth, { customFetch } from "next-auth"
import Authentik from "next-auth/providers/authentik"
import Credentials from "next-auth/providers/credentials"
import { getAuthentikConfig } from "@/lib/sso-config"

const BACKEND_JWT_LIFETIME_MS = 2 * 60 * 60 * 1000
const REFRESH_THRESHOLD_MS = 30 * 60 * 1000
const SSO_SESSION_CHECK_INTERVAL_MS = 2 * 1000

const authentikConfig = getAuthentikConfig()

function extractSidFromIdToken(idToken?: string): string | undefined {
  if (!idToken) return undefined
  try {
    const parts = idToken.split(".")
    if (parts.length !== 3) return undefined
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=")
    const payload = JSON.parse(atob(padded))
    return typeof payload?.sid === "string" && payload.sid.trim()
      ? payload.sid.trim()
      : undefined
  } catch {
    return undefined
  }
}

async function checkRemoteSsoSession(
  sid: string,
): Promise<"active" | "inactive" | "unknown"> {
  if (!authentikConfig.enabled || !sid) return "unknown"

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3000)

  try {
    const issuerUrl = new URL(authentikConfig.issuer)
    const internalRaw = (process.env.AUTH_AUTHENTIK_INTERNAL_URL || "").trim()
    const baseOrigin = internalRaw ? new URL(internalRaw).origin : issuerUrl.origin
    const basePath = issuerUrl.pathname.replace(/\/+$/, "")
    const checkUrl = `${baseOrigin}${basePath}/session/check`

    const basicCreds = btoa(
      `${encodeURIComponent(authentikConfig.clientId).replace(/%20/g, "+")}:${encodeURIComponent(authentikConfig.clientSecret).replace(/%20/g, "+")}`,
    )

    const res = await fetch(checkUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicCreds}`,
        "X-Forwarded-Host": issuerUrl.host,
        "X-Forwarded-Proto": issuerUrl.protocol.replace(":", ""),
      },
      body: new URLSearchParams({ sid }).toString(),
      cache: "no-store",
      signal: controller.signal,
    })

    if (!res.ok) return "unknown"
    const data = await res.json().catch(() => null)
    if (data && data.active === false) return "inactive"
    if (data && data.active === true) return "active"
    return "unknown"
  } catch {
    return "unknown"
  } finally {
    clearTimeout(timeout)
  }
}

const providers: any[] = []

if (!authentikConfig.enabled) {
  providers.push(
    Credentials({
      credentials: {
        login: { label: "Usuário ou Email", type: "text" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        const login = String(credentials?.login ?? "").trim()
        const password = String(credentials?.password ?? "")

        if (!login || !password) {
          return null
        }

        try {
          const apiBaseUrl =
            process.env.NEXT_API_URL ||
            process.env.NEXT_PUBLIC_API_URL ||
            "http://localhost:3004"
          const res = await fetch(apiBaseUrl + "/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email: login, password }),
            headers: { "Content-Type": "application/json" },
          })
          const data = await res.json()

          if (res.ok && data.user && data.access_token) {
            return {
              id: data.user.id,
              name: data.user.name,
              email: data.user.email,
              image: data.user.image,
              isSuperAdmin: data.user.isSuperAdmin,
              groups: data.user.groups,
              accessToken: data.access_token,
              authProvider: "local" as const,
            }
          }
          return null
        } catch (error) {
          console.error("Error in authorize:", error)
          return null
        }
      },
    }),
  )
}

if (authentikConfig.enabled) {
  const issuerUrl = new URL(authentikConfig.issuer)
  const issuerOrigin = issuerUrl.origin
  const internalRaw = (process.env.AUTH_AUTHENTIK_INTERNAL_URL || "").trim()
  const internalOrigin = internalRaw ? new URL(internalRaw).origin : null

  const authentikFetch = internalOrigin
    ? (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url
        const rewrittenUrl = rawUrl.startsWith(issuerOrigin)
          ? `${internalOrigin}${rawUrl.slice(issuerOrigin.length)}`
          : rawUrl
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined),
        )
        headers.set("X-Forwarded-Host", issuerUrl.host)
        headers.set("X-Forwarded-Proto", issuerUrl.protocol.replace(":", ""))
        return fetch(rewrittenUrl, { ...init, headers })
      }
    : undefined

  providers.push(
    Authentik({
      clientId: authentikConfig.clientId,
      clientSecret: authentikConfig.clientSecret,
      issuer: authentikConfig.issuer,
      authorization: {
        params: {
          scope: "openid profile email",
        },
      },
      ...(authentikFetch ? { [customFetch]: authentikFetch } : {}),
    }),
  )
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  basePath: "/nexus/api/auth",
  trustHost: true,
  pages: {
    signIn: "/nexus/login",
    error: "/nexus/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 60, // 30 minutos de sessão
    updateAge: 10 * 60, // Atualiza o cookie a cada 10 minutos se ativo
  },
  providers,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "authentik") {
        return true
      }

      if (!account.id_token) {
        return "/nexus/login?error=SsoAccessDenied"
      }

      try {
        const apiBaseUrl =
          process.env.NEXT_API_URL ||
          process.env.NEXT_PUBLIC_API_URL ||
          "http://localhost:3004"
        const res = await fetch(`${apiBaseUrl}/api/auth/sso/authentik`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idToken: account.id_token,
            accessToken: account.access_token,
          }),
          cache: "no-store",
        })
        const data = await res.json().catch(() => null)

        if (!res.ok || !data?.user || !data?.access_token) {
          return "/nexus/login?error=SsoAccessDenied"
        }

        user.id = data.user.id
        user.name = data.user.name
        user.email = data.user.email
        user.image = data.user.image
        user.isSuperAdmin = Boolean(data.user.isSuperAdmin)
        user.groups = Array.isArray(data.user.groups) ? data.user.groups : []
        user.accessToken = data.access_token
        user.authProvider = "authentik"
        user.ssoSessionId =
          data.user.ssoSessionId || extractSidFromIdToken(account.id_token)
        return true
      } catch (error) {
        console.error("[Auth] Erro ao validar SSO Authentik no backend:", error)
        return "/nexus/login?error=SsoAccessDenied"
      }
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id
        token.isSuperAdmin = user.isSuperAdmin
        token.groups = user.groups
        token.accessToken = user.accessToken
        token.accessTokenExpiresAt = Date.now() + BACKEND_JWT_LIFETIME_MS - REFRESH_THRESHOLD_MS
        token.isDisabled = false
        token.authProvider = user.authProvider ?? "local"
        token.ssoSessionId = user.ssoSessionId
        token.ssoCheckedAt = Date.now()
        return token
      }

      if (
        token.authProvider === "authentik" &&
        token.ssoSessionId &&
        !token.isDisabled &&
        Date.now() - (token.ssoCheckedAt || 0) >= SSO_SESSION_CHECK_INTERVAL_MS
      ) {
        const status = await checkRemoteSsoSession(token.ssoSessionId)
        token.ssoCheckedAt = Date.now()
        if (status === "inactive") {
          token.isDisabled = true
          token.accessToken = ""
          return token
        }
      }

      if (token.accessToken && Date.now() >= (token.accessTokenExpiresAt || 0)) {
        try {
          const apiBaseUrl = process.env.NEXT_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3004"
          const res = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token.accessToken}`,
            },
            cache: "no-store",
          })

          if (res.ok) {
            const data = await res.json()
            if (data?.access_token) {
              token.accessToken = data.access_token
              token.isSuperAdmin = data.user?.isSuperAdmin ?? token.isSuperAdmin
              token.groups = data.user?.groups ?? token.groups
              token.authProvider = data.user?.authProvider ?? token.authProvider
              token.accessTokenExpiresAt = Date.now() + BACKEND_JWT_LIFETIME_MS - REFRESH_THRESHOLD_MS
              token.isDisabled = false
            }
          } else if (res.status === 401) {
            token.isDisabled = true
            token.accessToken = ""
          }
        } catch (error) {
          console.error("[Auth] Erro ao renovar token JWT silenciosamente:", error)
        }
      }

      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.isSuperAdmin = !!token.isSuperAdmin
        session.user.groups = (token.groups as string[]) || []
        session.user.id = token.sub as string
        session.user.accessToken = token.accessToken as string
        session.user.isDisabled = !!token.isDisabled
        session.user.authProvider = token.authProvider ?? "local"
        session.user.ssoSessionId = token.ssoSessionId
      }
      return session
    }
  }
})
