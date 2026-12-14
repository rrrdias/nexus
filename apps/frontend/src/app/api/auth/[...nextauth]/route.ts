import { NextRequest } from "next/server"
import { handlers } from "@/auth"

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
  return handlers.GET(withAuthBasePath(req))
}

export async function POST(req: NextRequest) {
  return handlers.POST(withAuthBasePath(req))
}
