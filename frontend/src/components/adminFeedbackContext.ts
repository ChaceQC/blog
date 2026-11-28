import { createContext, useContext } from 'react'

export type AdminToastTone = 'success' | 'error' | 'warning' | 'info'

export type AdminToastItem = {
  id: number
  message: string
  tone: AdminToastTone
}

export type AdminConfirmOptions = {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
}

export type AdminFeedbackContextValue = {
  notify: (message: string, tone?: AdminToastTone, durationMs?: number) => void
  confirm: (options: AdminConfirmOptions) => Promise<boolean>
}

const fallbackFeedback: AdminFeedbackContextValue = {
  notify: () => {},
  confirm: (options) =>
    Promise.resolve(
      window.confirm(
        options.description
          ? `${options.title}\n\n${options.description}`
          : options.title,
      ),
    ),
}

export const AdminFeedbackContext =
  createContext<AdminFeedbackContextValue>(fallbackFeedback)

export function useAdminFeedback() {
  return useContext(AdminFeedbackContext)
}
