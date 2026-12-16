"use client"

import React, {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react"
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export type NexusToastVariant = "success" | "error" | "warning" | "info"

interface ToastItem {
  id: string
  message: string
  variant: NexusToastVariant
  title?: string
}

export interface NexusConfirmOptions {
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

interface NexusFeedbackContextValue {
  showToast: (
    message: string,
    variant?: NexusToastVariant,
    title?: string
  ) => void
  confirmAction: (options: NexusConfirmOptions) => Promise<boolean>
}

const NexusFeedbackContext = createContext<NexusFeedbackContextValue | null>(
  null
)

const VARIANT_STYLES: Record<
  NexusToastVariant,
  {
    border: string
    iconBg: string
    iconColor: string
    defaultTitle: string
    Icon: React.ComponentType<{ className?: string }>
  }
> = {
  success: {
    border: "border-l-emerald-500",
    iconBg: "bg-emerald-50 border-emerald-200",
    iconColor: "text-emerald-600",
    defaultTitle: "Sucesso",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-l-rose-500",
    iconBg: "bg-rose-50 border-rose-200",
    iconColor: "text-rose-600",
    defaultTitle: "Atenção",
    Icon: AlertCircle,
  },
  warning: {
    border: "border-l-amber-500",
    iconBg: "bg-amber-50 border-amber-200",
    iconColor: "text-amber-600",
    defaultTitle: "Aviso",
    Icon: AlertTriangle,
  },
  info: {
    border: "border-l-blue-600",
    iconBg: "bg-blue-50 border-blue-200",
    iconColor: "text-blue-600",
    defaultTitle: "Informação",
    Icon: Info,
  },
}

export function NexusFeedbackProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [confirmState, setConfirmState] = useState<NexusConfirmOptions | null>(
    null
  )
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null)

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const showToast = useCallback(
    (
      message: string,
      variant: NexusToastVariant = "info",
      title?: string
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      setToasts((prev) => [...prev.slice(-4), { id, message, variant, title }])
      setTimeout(() => {
        dismissToast(id)
      }, 5500)
    },
    [dismissToast]
  )

  const confirmAction = useCallback((options: NexusConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false)
      }
      resolverRef.current = resolve
      setConfirmState(options)
    })
  }, [])

  const handleConfirmClose = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setConfirmState(null)
    if (resolve) resolve(confirmed)
  }, [])

  return (
    <NexusFeedbackContext.Provider value={{ showToast, confirmAction }}>
      {children}

      {/* Pilha de Notificações no Padrão Nexus */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 right-4 z-[100] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
        >
          {toasts.map((toast) => {
            const style = VARIANT_STYLES[toast.variant]
            const Icon = style.Icon
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 dark:border-border border-l-4 ${style.border} bg-white dark:bg-popover p-3.5 shadow-xl animate-in fade-in slide-in-from-top-2 duration-200`}
              >
                <div
                  className={`w-8 h-8 rounded-lg border ${style.iconBg} flex items-center justify-center shrink-0 mt-0.5`}
                >
                  <Icon className={`w-4 h-4 ${style.iconColor}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-extrabold text-navy dark:text-slate-100">
                    {toast.title || style.defaultTitle}
                  </p>
                  <p className="text-xs text-[#5F6775] dark:text-slate-300 leading-relaxed mt-0.5 break-words">
                    {toast.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Fechar notificação"
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de Confirmação no Padrão Nexus */}
      <AlertDialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => {
          if (!open) handleConfirmClose(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia
              className={
                confirmState?.destructive
                  ? "bg-rose-50 text-rose-600 border border-rose-200"
                  : "bg-amber-50 text-amber-600 border border-amber-200"
              }
            >
              <AlertTriangle className="w-5 h-5" />
            </AlertDialogMedia>
            <AlertDialogTitle className="text-navy dark:text-slate-100 font-extrabold">
              {confirmState?.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-[#5F6775] dark:text-slate-300 leading-relaxed">
              {confirmState?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => handleConfirmClose(false)}
              className="cursor-pointer"
            >
              {confirmState?.cancelLabel || "Cancelar"}
            </AlertDialogCancel>
            <AlertDialogAction
              variant={confirmState?.destructive ? "destructive" : "default"}
              onClick={() => handleConfirmClose(true)}
              className={
                confirmState?.destructive
                  ? "cursor-pointer"
                  : "bg-navy hover:bg-navy-light text-white dark:bg-green-brand dark:text-navy dark:hover:bg-green-brand/90 cursor-pointer"
              }
            >
              {confirmState?.confirmLabel || "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </NexusFeedbackContext.Provider>
  )
}

export function useNexusFeedback() {
  const ctx = useContext(NexusFeedbackContext)
  if (!ctx) {
    throw new Error(
      "useNexusFeedback deve ser usado dentro de NexusFeedbackProvider"
    )
  }
  return ctx
}
