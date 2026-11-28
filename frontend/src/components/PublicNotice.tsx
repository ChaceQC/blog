import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

type PublicNoticeProps = {
  tone?: 'info' | 'success' | 'error'
  message: string
  onDismiss?: () => void
}

export function PublicNotice({
  tone = 'info',
  message,
  onDismiss,
}: PublicNoticeProps) {
  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info

  return (
    <div
      className={`public-notice public-notice--${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
      <span>{message}</span>
      {onDismiss ? (
        <button
          aria-label="关闭提示"
          className="public-notice__close"
          onClick={onDismiss}
          type="button"
        >
          <X size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}
