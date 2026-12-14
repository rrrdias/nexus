import { DefaultSession, DefaultUser } from "next-auth"
import { DefaultJWT } from "next-auth/jwt"

declare module "next-auth" {
  interface User extends DefaultUser {
    isSuperAdmin?: boolean
    groups?: string[]
    accessToken?: string
    isDisabled?: boolean
    authProvider?: "local" | "authentik"
    ssoSessionId?: string
  }

  interface Session {
    user: {
      id: string
      name?: string | null
      email?: string | null
      image?: string | null
      isSuperAdmin?: boolean
      groups?: string[]
      accessToken?: string
      isDisabled?: boolean
      authProvider?: "local" | "authentik"
      ssoSessionId?: string
    } & DefaultSession["user"]
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    isSuperAdmin?: boolean
    groups?: string[]
    accessToken?: string
    accessTokenExpiresAt?: number
    isDisabled?: boolean
    authProvider?: "local" | "authentik"
    ssoSessionId?: string
    ssoCheckedAt?: number
  }
}
