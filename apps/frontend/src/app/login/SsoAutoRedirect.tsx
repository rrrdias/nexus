"use client"

import { useEffect } from "react"

export function SsoAutoRedirect() {
  useEffect(() => {
    window.location.replace("/nexus/sso?callbackUrl=%2Fnexus")
  }, [])

  return null
}
