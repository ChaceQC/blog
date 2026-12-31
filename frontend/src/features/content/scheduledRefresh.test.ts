import { describe, expect, it } from 'vitest'

import { createEmptyPostForm } from './postForm.ts'
import {
  computeScheduledRefreshDelayMs,
  findNextScheduledPublishAt,
  getNextScheduledRefreshDelayMs,
  MAX_SCHEDULED_REFRESH_DELAY_MS,
  MIN_SCHEDULED_REFRESH_DELAY_MS,
  SCHEDULED_REFRESH_BUFFER_MS,
  syncAutoPublishedFormStatus,
} from './scheduledRefresh.ts'

import type { PostFormPayload } from './types.ts'

function makeForm(overrides: Partial<PostFormPayload> = {}): PostFormPayload {
  return {
    ...createEmptyPostForm([]),
    title: '定时文章标题',
    slug: 'scheduled-post',
    content_md: '正文内容',
    status: 'scheduled',
    published_at: '2026-06-29T18:05',
    ...overrides,
  }
}

describe('scheduledRefresh helpers', () => {
  it('无定时文章或定时时间无效时返回 null', () => {
    const now = Date.parse('2026-06-29T10:00:00Z')

    expect(findNextScheduledPublishAt([])).toBeNull()
    expect(
      findNextScheduledPublishAt([
        { status: 'draft', published_at: '2026-06-29T10:05:00Z' },
        { status: 'published', published_at: '2026-06-29T10:02:00Z' },
        { status: 'archived', published_at: '2026-06-29T10:01:00Z' },
        { status: 'scheduled', published_at: null },
        { status: 'scheduled', published_at: '' },
        { status: 'scheduled', published_at: 'not-a-valid-date' },
      ]),
    ).toBeNull()
    expect(getNextScheduledRefreshDelayMs([], now)).toBeNull()
    expect(computeScheduledRefreshDelayMs(null, now)).toBeNull()
    expect(computeScheduledRefreshDelayMs(Number.NaN, now)).toBeNull()
  })

  it('从多篇定时文章中选出最早的发布时间戳并兼容无时区 UTC 与带偏移格式', () => {
    const earliest = findNextScheduledPublishAt([
      { status: 'published', published_at: '2026-06-29T09:00:00Z' },
      { status: 'scheduled', published_at: '2026-06-29T10:30:00Z' },
      // 无时区按 UTC 解析：10:05:00Z
      { status: 'scheduled', published_at: '2026-06-29T10:05:00' },
      // 北京时间 18:10 = UTC 10:10
      { status: 'scheduled', published_at: '2026-06-29T18:10:00+08:00' },
    ])

    expect(earliest).toBe(Date.parse('2026-06-29T10:05:00Z'))
  })

  it('计算未来定时文章的刷新延迟并附加 1 秒时钟误差缓冲', () => {
    const now = Date.parse('2026-06-29T10:00:00Z')
    const delay = getNextScheduledRefreshDelayMs(
      [
        { status: 'scheduled', published_at: '2026-06-29T10:05:00Z' },
        { status: 'scheduled', published_at: '2026-06-29T10:00:45Z' },
      ],
      now,
    )

    expect(delay).toBe(45_000 + SCHEDULED_REFRESH_BUFFER_MS)
  })

  it('定时文章已到期或刚好到点时返回最小 1 秒延迟', () => {
    const now = Date.parse('2026-06-29T10:00:00Z')

    expect(
      getNextScheduledRefreshDelayMs(
        [{ status: 'scheduled', published_at: '2026-06-29T09:55:00Z' }],
        now,
      ),
    ).toBe(MIN_SCHEDULED_REFRESH_DELAY_MS)

    expect(
      getNextScheduledRefreshDelayMs(
        [{ status: 'scheduled', published_at: '2026-06-29T10:00:00Z' }],
        now,
      ),
    ).toBe(MIN_SCHEDULED_REFRESH_DELAY_MS)
  })

  it('距离发布超过 1 小时时将单次等待截断为 1 小时上限', () => {
    const now = Date.parse('2026-06-29T10:00:00Z')

    expect(
      getNextScheduledRefreshDelayMs(
        [{ status: 'scheduled', published_at: '2026-06-29T13:00:00Z' }],
        now,
      ),
    ).toBe(MAX_SCHEDULED_REFRESH_DELAY_MS)

    // 距离 59 分 59.5 秒 + 1 秒缓冲 = 60 分 0.5 秒，应截断到 1 小时
    expect(
      computeScheduledRefreshDelayMs(now + 3_599_500, now),
    ).toBe(MAX_SCHEDULED_REFRESH_DELAY_MS)
  })

  it('syncAutoPublishedFormStatus 仅在定时文章被服务端转正为 published 时同步 status 且保留用户编辑', () => {
    const editingForm = makeForm({
      title: '正在修改的新标题',
      content_md: '正在修改的新正文',
      status: 'scheduled',
      category_names: ['随笔'],
      tag_names: ['测试'],
    })

    const synced = syncAutoPublishedFormStatus(editingForm, {
      status: 'published',
    })

    expect(synced).not.toBe(editingForm)
    expect(synced?.status).toBe('published')
    expect(synced?.title).toBe('正在修改的新标题')
    expect(synced?.content_md).toBe('正在修改的新正文')
    expect(synced?.category_names).toEqual(['随笔'])
    expect(synced?.tag_names).toEqual(['测试'])
    expect(synced?.published_at).toBe('2026-06-29T18:05')
  })

  it('syncAutoPublishedFormStatus 在非转正场景下保持原表单引用不变', () => {
    const scheduledForm = makeForm({ status: 'scheduled' })
    const draftForm = makeForm({ status: 'draft' })

    expect(syncAutoPublishedFormStatus(null, { status: 'published' })).toBeNull()
    expect(syncAutoPublishedFormStatus(scheduledForm, null)).toBe(scheduledForm)
    expect(
      syncAutoPublishedFormStatus(scheduledForm, { status: 'scheduled' }),
    ).toBe(scheduledForm)
    expect(
      syncAutoPublishedFormStatus(scheduledForm, { status: 'draft' }),
    ).toBe(scheduledForm)
    expect(
      syncAutoPublishedFormStatus(draftForm, { status: 'published' }),
    ).toBe(draftForm)
  })
})
