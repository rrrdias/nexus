import { auth } from "@/auth"
import { NextResponse } from "next/server"
import {
  createStudentSessionToken,
  verifyStudentSessionToken,
} from "@/lib/student-session"
import { getAuthentikOrigin, isAuthentikEnabled } from "@/lib/sso-config"

type AuthMiddlewareRequest = Parameters<Parameters<typeof auth>[0]>[0]

function clearAuthCookies(req: AuthMiddlewareRequest, res: NextResponse) {
  for (const cookie of req.cookies.getAll()) {
    if (cookie.name.includes("session-token")) {
      res.cookies.set(cookie.name, "", { maxAge: 0, path: "/" })
    }
  }
}

function isDocumentNavigation(req: AuthMiddlewareRequest): boolean {
  if (req.headers.get("rsc") === "1") return false
  if (req.headers.get("next-router-prefetch")) return false
  const purpose = (
    req.headers.get("purpose") ||
    req.headers.get("sec-purpose") ||
    ""
  ).toLowerCase()
  if (purpose.includes("prefetch")) return false
  const secFetchDest = req.headers.get("sec-fetch-dest")
  if (secFetchDest && secFetchDest !== "document") return false
  const secFetchMode = req.headers.get("sec-fetch-mode")
  if (secFetchMode && secFetchMode !== "navigate") return false
  return true
}

function shouldAutoSso(req: AuthMiddlewareRequest): boolean {
  if (!isAuthentikEnabled()) return false
  if (!isDocumentNavigation(req)) return false
  const authentikOrigin = getAuthentikOrigin()
  const referer = req.headers.get('referer') || ''
  const cameFromAuthentik =
    Boolean(authentikOrigin) && referer.startsWith(authentikOrigin!)
  return (
    process.env.AUTH_SSO_AUTO_REDIRECT === 'true' ||
    req.nextUrl.searchParams.get('sso') === '1' ||
    cameFromAuthentik
  )
}

function buildSsoRedirectUrl(req: AuthMiddlewareRequest, pathname: string): URL {
  const ssoUrl = new URL('/nexus/sso', req.url)
  const targetPath = pathname.startsWith('/nexus')
    ? `${pathname}${req.nextUrl.search}`
    : `/nexus${pathname === '/' ? '' : pathname}${req.nextUrl.search}`
  ssoUrl.searchParams.set('callbackUrl', targetPath)
  return ssoUrl
}

export default auth(async (req) => {
  const isLoggedIn = !!req.auth
  const pathname = req.nextUrl.pathname

  const isOnApiAuth = pathname.includes('/api/auth')
  const isOnSso =
    pathname === '/sso' ||
    pathname === '/nexus/sso' ||
    pathname.startsWith('/sso/') ||
    pathname.startsWith('/nexus/sso/')
  const isOnLogin = pathname === '/login' || pathname === '/nexus/login' || pathname.endsWith('/login')
  const isAgendamentoRoute =
    pathname === '/agendamento' ||
    pathname.startsWith('/agendamento/') ||
    pathname === '/nexus/agendamento' ||
    pathname.startsWith('/nexus/agendamento/')
  const isPublicRoute =
    isAgendamentoRoute ||
    pathname.includes('/api/public') ||
    pathname.includes('/loadingpage') ||
    pathname.includes('/landingpage') ||
    pathname.includes('/recuperar-senha')

  // Ignora completamente recursos estáticos e internos do Next.js (CSS, JS, Fontes, Imagens)
  if (
    pathname.includes('/_next') ||
    pathname.startsWith('/static') ||
    /\.(css|js|map|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|eot)$/i.test(pathname)
  ) {
    return
  }

  if (isOnApiAuth || isOnSso) return

  // Tratamento da rota pública de agendamento de provas com sessão segura HMAC de 30 minutos
  if (isPublicRoute) {
    if (isAgendamentoRoute) {
      const urlMat =
        req.nextUrl.searchParams.get('matricula')?.trim() ||
        req.nextUrl.searchParams.get('userid')?.trim()
      const existingCookie = req.cookies.get('nexus_student_session')?.value?.trim()

      if (urlMat && /^[A-Za-z0-9_-]{1,32}$/.test(urlMat)) {
        // Nova sessão iniciada ou alternada a partir da URL
        const token = await createStudentSessionToken(urlMat)
        const res = NextResponse.next()
        res.cookies.set('nexus_student_session', token, {
          maxAge: 30 * 60, // 30 minutos em segundos (1800s)
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
        })
        return res
      }

      if (existingCookie) {
        const verifyRes = await verifyStudentSessionToken(existingCookie)
        if (!verifyRes.valid) {
          // Token inválido, adulterado ou expirado -> remove cookie
          const res = NextResponse.next()
          res.cookies.delete('nexus_student_session')
          return res
        }
      }
    }
    return
  }

  const canAutoRedirectLoginPage =
    isOnLogin &&
    req.method === 'GET' &&
    !req.nextUrl.searchParams.get('error') &&
    req.nextUrl.searchParams.get('local') !== '1' &&
    shouldAutoSso(req)

  // Não autenticado tentando acessar rota protegida (ou diretamente /nexus/login) -> redireciona ao SSO quando aplicável
  if (!isLoggedIn) {
    if (canAutoRedirectLoginPage) {
      return NextResponse.redirect(buildSsoRedirectUrl(req, '/nexus'))
    }

    if (!isOnLogin) {
      if (shouldAutoSso(req)) {
        return NextResponse.redirect(buildSsoRedirectUrl(req, pathname))
      }

      const loginUrl = new URL('/nexus/login', req.url)
      return NextResponse.redirect(loginUrl)
    }

    return
  }

  // Usuário desativado ou sessão encerrada no Portal Único -> limpa sessão local imediatamente
  if (isLoggedIn && req.auth?.user?.isDisabled) {
    if (isOnLogin) {
      if (canAutoRedirectLoginPage) {
        const res = NextResponse.redirect(buildSsoRedirectUrl(req, '/nexus'))
        clearAuthCookies(req, res)
        return res
      }
      const res = NextResponse.next()
      clearAuthCookies(req, res)
      return res
    }
    const targetUrl = shouldAutoSso(req)
      ? buildSsoRedirectUrl(req, pathname)
      : new URL('/nexus/login', req.url)
    const res = NextResponse.redirect(targetUrl)
    clearAuthCookies(req, res)
    return res
  }

  // Já autenticado na tela de login -> manda para /nexus
  if (isLoggedIn && isOnLogin) {
    const homeUrl = new URL('/nexus', req.url)
    return NextResponse.redirect(homeUrl)
  }
})

export const config = {
  matcher: [
    '/',
    '/((?!api/auth|_next/static|_next/image|favicon.ico|favicon.svg|.*\\.svg$).*)',
  ],
}
