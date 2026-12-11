"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { deleteGroup } from "@/app/actions/groups"

interface DeleteGroupButtonProps {
  groupId: string
  groupName: string
}

export function DeleteGroupButton({ groupId, groupName }: DeleteGroupButtonProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const handleConfirm = () => {
    setErrorMsg(null)
    startTransition(async () => {
      const res = await deleteGroup(groupId)
      if (!res?.success) {
        setErrorMsg(res?.error || "Não foi possível excluir o grupo.")
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        type="button"
        onClick={() => {
          setErrorMsg(null)
          setOpen(true)
        }}
        aria-label={`Excluir grupo ${groupName}`}
        className="h-8 w-8 p-0 text-[#5F6775] hover:text-[#E53935] cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </Button>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir grupo &quot;{groupName}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação removerá o grupo e todos os vínculos de permissões associados a ele. Os usuários não serão excluídos, mas perderão os módulos herdados por este grupo.
            </AlertDialogDescription>
            {errorMsg && (
              <p className="text-xs font-medium text-red-600 mt-2">{errorMsg}</p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirm()
              }}
              disabled={isPending}
              className="bg-[#E53935] hover:bg-red-700 text-white"
            >
              {isPending ? "Excluindo..." : "Excluir Grupo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
