export type StatusTone =
  | 'draft'
  | 'published'
  | 'scheduled'
  | 'archived'
  | 'pending'
  | 'healthy'
  | 'rejected'
  | 'spam'
  | 'deleted'
  | 'public'
  | 'private'
  | 'hidden'
  | 'info'
  | 'warning'
  | 'danger'
  | 'neutral'

type StatusBadgeProps = {
  tone: StatusTone
  children: string
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <span className={`status-badge status-badge--${tone}`}>{children}</span>
}
