import {
  AlertCircle,
  CheckCircle2,
  Info,
  TriangleAlert,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'

import {
  AdminFeedbackContext,
  type AdminConfirmOptions,
  type AdminToastItem,
  type AdminToastTone,
} from './adminFeedbackContext.ts'
import { AdminModal } from './AdminModal.tsx'

type PendingConfirm = {
  options: AdminConfirmOptions
  resolve: (confirmed: boolean) => void
}

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
} satisfies Record<AdminToastTone, typeof CheckCircle2>

export function AdminFeedbackProvider({ children }: PropsWithChildren) {
  const [toasts, setToasts] = useState<AdminToastItem[]>([])
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null)
  const timersRef = useRef<Map<number, number>>(new Map())
  const nextIdRef = useRef(1)

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const notify = useCallback(
    (message: string, tone: AdminToastTone = 'info', durationMs?: number) => {
      const text = message.trim()
      if (!text) {
        return
      }
      const id = nextIdRef.current
      nextIdRef.current += 1
      setToasts((current) => [...current.slice(-3), { id, message: text, tone }])
      const timeout = durationMs ?? (tone === 'error' ? 5200 : 3200)
      if (timeout > 0) {
        const timer = window.setTimeout(() => {
          timersRef.current.delete(id)
          setToasts((current) => current.filter((item) => item.id !== id))
        }, timeout)
        timersRef.current.set(id, timer)
      }
    },
    [],
  )

  const confirm = useCallback((options: AdminConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm((current) => {
        if (current) {
          current.resolve(false)
        }
        return { options, resolve }
      })
    })
  }, [])

  const closeConfirm = useCallback((confirmed: boolean) => {
    setPendingConfirm((current) => {
      if (current) {
        current.resolve(confirmed)
      }
      return null
    })
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const value = useMemo(
    () => ({
      notify,
      confirm,
    }),
    [confirm, notify],
  )

  return (
    <AdminFeedbackContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions text"
        className="admin-toast-stack"
        role="region"
        aria-label="后台通知"
      >
        {toasts.map((toast) => {
          const Icon = TOAST_ICONS[toast.tone]
          return (
            <div
              className={`admin-toast admin-toast--${toast.tone}`}
              key={toast.id}
              role={toast.tone === 'error' ? 'alert' : 'status'}
            >
              <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
              <span>{toast.message}</span>
              <button
                aria-label="关闭通知"
                className="admin-toast__close"
                onClick={() => dismissToast(toast.id)}
                type="button"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>

      <AdminModal
        className="admin-modal--confirm"
        isOpen={pendingConfirm !== null}
        onClose={() => closeConfirm(false)}
        title={pendingConfirm?.options.title ?? '确认操作'}
      >
        {pendingConfirm ? (
          <div className="admin-confirm">
            {pendingConfirm.options.description ? (
              <p className="admin-confirm__description">
                {pendingConfirm.options.description}
              </p>
            ) : null}
            <div className="admin-confirm__actions">
              <button
                className="text-button text-button--secondary"
                onClick={() => closeConfirm(false)}
                type="button"
              >
                {pendingConfirm.options.cancelLabel ?? '取消'}
              </button>
              <button
                className={
                  pendingConfirm.options.tone === 'danger'
                    ? 'text-button text-button--danger-solid'
                    : 'text-button'
                }
                onClick={() => closeConfirm(true)}
                type="button"
              >
                {pendingConfirm.options.confirmLabel ?? '确定'}
              </button>
            </div>
          </div>
        ) : null}
      </AdminModal>
    </AdminFeedbackContext.Provider>
  )
}
