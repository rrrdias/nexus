import { NextRequest, NextResponse } from "next/server"
import { handlers } from "@/auth"
import { isAuthentikEnabled } from "@/lib/sso-config"

const RETRY_COOKIE_NAME = "nexus_sso_retry"
const RECOVERABLE_CALLBACK_ERRORS = new Set([
  "Configuration",
  "OAuthCallbackError",
  "OAuthSignin",
  "Callback",
  "Default",
])

function getRequestOrigin(req: NextRequest): string {
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim()
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    req.nextUrl.protocol.replace(":", "") ||
    "http"
  if (host) {
    return `${proto}://${host}`
  }
  return req.nextUrl.origin
}

function redirectToFreshSso(req: NextRequest): NextResponse {
  const origin = getRequestOrigin(req)
  const res = NextResponse.redirect(new URL("/nexus/sso?callbackUrl=%2Fnexus", origin))
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private")
  res.headers.set("Pragma", "no-cache")
  res.headers.set("Expires", "0")
  res.cookies.set(RETRY_COOKIE_NAME, "1", {
    maxAge: 15,
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/nexus",
  })
  return res
}

function withAuthBasePath(req: NextRequest): NextRequest {
  const pathname = req.nextUrl.pathname
  if (pathname.startsWith("/api/auth")) {
    const rewrittenUrl = new URL(req.url)
    rewrittenUrl.pathname = `/nexus${pathname}`
    return new NextRequest(rewrittenUrl, req)
  }
  return req
}

export async function GET(req: NextRequest) {
  const rewrittenReq = withAuthBasePath(req)
  const pathname = rewrittenReq.nextUrl.pathname
  const isAuthentikCallback = pathname.endsWith("/callback/authentik")
  const hasRetryGuard = req.cookies.get(RETRY_COOKIE_NAME)?.value === "1"

  if (isAuthentikCallback && isAuthentikEnabled()) {
    if (rewrittenReq.nextUrl.searchParams.get("error") === "access_denied") {
      const deniedRes = NextResponse.redirect(
        new URL("/nexus/login?error=SsoAccessDenied", getRequestOrigin(req)),
      )
      deniedRes.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private")
      deniedRes.headers.set("Pragma", "no-cache")
      deniedRes.headers.set("Expires", "0")
      return deniedRes
    }

    const hasPkceCookie = req.cookies
      .getAll()
      .some((c) => c.name.includes("pkce.code_verifier"))

    if (!hasRetryGuard && rewrittenReq.nextUrl.searchParams.has("code") && !hasPkceCookie) {
      return redirectToFreshSso(req)
    }
  }

  const res = await handlers.GET(rewrittenReq)

  if (
    isAuthentikCallback &&
    isAuthentikEnabled() &&
    !hasRetryGuard &&
    res.status >= 300 &&
    res.status < 400
  ) {
    const location = res.headers.get("location") || ""
    try {
      const parsed = new URL(location, req.url)
      const err = parsed.searchParams.get("error") || ""
      if (parsed.pathname.endsWith("/login") && RECOVERABLE_CALLBACK_ERRORS.has(err)) {
        return redirectToFreshSso(req)
      }
    } catch {
      // Ignora URL malformada
    }
  }

  return res
}

export async function POST(req: NextRequest) {
  return handlers.POST(withAuthBasePath(req))
}
