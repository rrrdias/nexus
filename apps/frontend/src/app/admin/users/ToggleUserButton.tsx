"use client"

import { useTransition } from "react"
import { Switch } from "@/components/ui/switch"
import { toggleUserActive } from "@/app/actions/users"

interface Props {
  userId: string
  isActive: boolean
  userLabel?: string
}

export function ToggleUserButton({ userId, isActive, userLabel }: Props) {
  const [isPending, startTransition] = useTransition()

  function handleToggle() {
    startTransition(async () => {
      await toggleUserActive(userId, !isActive)
    })
  }

  const label = isActive
    ? `Desativar ${userLabel || "usuário"}`
    : `Ativar ${userLabel || "usuário"}`

  return (
    <Switch
      checked={isActive}
      onCheckedChange={handleToggle}
      disabled={isPending}
      aria-label={label}
    />
  )
}
