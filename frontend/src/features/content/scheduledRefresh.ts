import { parseApiTime } from '../../utils/datetime.ts'

import type { AdminPostItem, PostFormPayload } from './types.ts'

export const SCHEDULED_REFRESH_BUFFER_MS = 1_000
export const MIN_SCHEDULED_REFRESH_DELAY_MS = 1_000
export const MAX_SCHEDULED_REFRESH_DELAY_MS = 3_600_000

/**
 * 从文章列表中找出所有定时发布文章中最早的一个发布时间戳（毫秒）。
 * 若不存在有效的定时发布文章，返回 null。
 */
export function findNextScheduledPublishAt(
  posts: ReadonlyArray<Pick<AdminPostItem, 'status' | 'published_at'>>,
): number | null {
  let earliest: number | null = null

  for (const post of posts) {
    if (post.status !== 'scheduled' || !post.published_at) {
      continue
    }
    const timestamp = parseApiTime(post.published_at)
    if (!Number.isFinite(timestamp)) {
      continue
    }
    if (earliest === null || timestamp < earliest) {
      earliest = timestamp
    }
  }

  return earliest
}

/**
 * 计算下一次定时到期自动刷新的延迟（毫秒）。
 * - 到点后追加 1 秒缓冲，避免时钟毫秒误差；
 * - 最短 1 秒，最长截断为 1 小时，防止 32-bit 定时器溢出；
 * - 无有效定时时间戳时返回 null。
 */
export function computeScheduledRefreshDelayMs(
  nextScheduledAt: number | null,
  nowMs: number = Date.now(),
): number | null {
  if (nextScheduledAt === null || !Number.isFinite(nextScheduledAt)) {
    return null
  }
  return Math.min(
    Math.max(
      nextScheduledAt - nowMs + SCHEDULED_REFRESH_BUFFER_MS,
      MIN_SCHEDULED_REFRESH_DELAY_MS,
    ),
    MAX_SCHEDULED_REFRESH_DELAY_MS,
  )
}

/**
 * 直接根据文章列表与当前时间计算下一次定时刷新延迟（毫秒）。
 */
export function getNextScheduledRefreshDelayMs(
  posts: ReadonlyArray<Pick<AdminPostItem, 'status' | 'published_at'>>,
  nowMs: number = Date.now(),
): number | null {
  const nextScheduledAt = findNextScheduledPublishAt(posts)
  return computeScheduledRefreshDelayMs(nextScheduledAt, nowMs)
}

/**
 * 当选中的定时文章在服务端已自动转正为 published 时，
 * 仅将表单中的 status 同步为 published，不覆盖用户正在编辑的其他字段。
 */
export function syncAutoPublishedFormStatus(
  form: PostFormPayload | null,
  selectedPost: Pick<AdminPostItem, 'status'> | null,
): PostFormPayload | null {
  if (
    form !== null &&
    selectedPost !== null &&
    selectedPost.status === 'published' &&
    form.status === 'scheduled'
  ) {
    return {
      ...form,
      status: 'published',
    }
  }
  return form
}
