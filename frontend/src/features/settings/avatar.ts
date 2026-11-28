export const DEFAULT_AVATAR_URL = '/default-avatar.svg'

export function fallbackToDefaultAvatar(event: {
  currentTarget: HTMLImageElement
}) {
  if (event.currentTarget.src.endsWith(DEFAULT_AVATAR_URL)) {
    return
  }
  event.currentTarget.src = DEFAULT_AVATAR_URL
}

export function extractOriginalAvatarUrl(avatarUrl: string | null | undefined): string {
  if (!avatarUrl) {
    return DEFAULT_AVATAR_URL
  }
  const marker = '/api/public/avatar-cache/'
  const markerIndex = avatarUrl.indexOf(marker)
  if (markerIndex === -1) {
    return avatarUrl
  }
  const token = avatarUrl.slice(markerIndex + marker.length).split(/[?#]/, 1)[0]
  const payloadPart = token.split('.', 1)[0]
  if (!payloadPart) {
    return avatarUrl
  }
  try {
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const decoded = JSON.parse(new TextDecoder().decode(bytes)) as {
      url?: unknown
    }
    if (typeof decoded.url === 'string' && /^https?:\/\//i.test(decoded.url)) {
      return decoded.url
    }
  } catch {
    // 令牌格式无法解析时回退原值
  }
  return avatarUrl
}
