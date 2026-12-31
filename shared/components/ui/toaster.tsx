import { useToast } from "@shared/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@shared/components/ui/toast"

/**
 * XG58 (30/12/2026) — no xgestão (painel e admin), aviso sem variante é de
 * sucesso e sai verde; `info` fica neutro. Fora dele nada muda: o marketplace
 * segue com o aviso branco de sempre.
 */
function variantePorArea(variant: string | null | undefined) {
  const xgestao = typeof window !== "undefined" && /^\/(admin\/)?xgestao/.test(window.location.pathname)
  if (variant === "destructive") return "destructive" as const
  if (!xgestao) return "default" as const
  return variant === "info" ? ("info" as const) : ("success" as const)
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, variant, ...props }) {
        const v = variantePorArea(variant)
        return (
          <Toast key={id} {...props} variant={v} data-variante={v}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
