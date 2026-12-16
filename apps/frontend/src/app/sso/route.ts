import { NextRequest, NextResponse } from "next/server"
import { signIn } from "@/auth"
import { isAuthentikEnabled } from "@/lib/sso-config"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  if (!isAuthentikEnabled()) {
    return NextResponse.redirect(new URL("/nexus/login", req.url))
  }

  const rawCallback = req.nextUrl.searchParams.get("callbackUrl") || "/nexus"
  const safeRedirectTo =
    rawCallback.startsWith("/") && !rawCallback.startsWith("//")
      ? rawCallback
      : "/nexus"

  return await signIn("authentik", { redirectTo: safeRedirectTo })
}
