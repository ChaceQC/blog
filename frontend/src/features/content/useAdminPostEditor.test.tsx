import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AdminFeedbackContext } from '../../components/adminFeedbackContext.ts'
import { listAdminPosts } from './api.ts'
import { useAdminPostEditor } from './useAdminPostEditor.ts'

import type { AuthSession } from '../auth/session.ts'
import type { AdminPostItem } from './types.ts'

vi.mock('./api.ts', () => ({
  createAdminPost: vi.fn(),
  deleteAdminPost: vi.fn(),
  listAdminPosts: vi.fn(),
  previewAdminPost: vi.fn(),
  publishAdminPost: vi.fn(),
  updateAdminPost: vi.fn(),
}))

const listAdminPostsMock = vi.mocked(listAdminPosts)

const mockSession: AuthSession = {
  csrfToken: 'csrf-token',
  expiresAt: Date.parse('2026-06-30T00:00:00Z'),
  expiresIn: 3600,
  user: {
    id: 1,
    username: 'admin',
    display_name: '管理员',
    roles: ['admin'],
    permissions: ['post:write', 'post:publish'],
  },
}

function makePost(overrides: Partial<AdminPostItem> = {}): AdminPostItem {
  return {
    id: 101,
    title: '定时文章',
    slug: 'scheduled-article',
    summary: '摘要',
    content_mode: 'markdown',
    content_md: '初始正文',
    content_html: '<p>初始正文</p>',
    embeds: [],
    raw_doc: null,
    status: 'scheduled',
    visibility: 'public',
    cover_file_id: null,
    author_id: 1,
    word_count: 4,
    seo_title: null,
    seo_description: null,
    seo_keywords: null,
    category_names: ['随笔'],
    tag_names: ['计划'],
    published_at: '2026-06-29T10:00:10Z',
    created_at: '2026-06-29T09:00:00Z',
    updated_at: '2026-06-29T09:00:00Z',
    ...overrides,
  }
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        AdminFeedbackContext.Provider,
        {
          value: {
            notify: vi.fn(),
            confirm: vi.fn(async () => true),
          },
        },
        children,
      ),
    )
  }
}

// TanStack Query 默认通过 setTimeout(cb, 0) 批处理渲染通知；
// 在 Node/jsdom 定时器模型下 0ms 会被钳位为 1ms，因此推进后补走 1ms 以刷新订阅渲染。
async function advanceAndFlush(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1)
  })
}

describe('useAdminPostEditor scheduled auto-refresh', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T10:00:00Z'))
    listAdminPostsMock.mockReset()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    })
  })

  afterEach(() => {
    cleanup()
    queryClient.clear()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('定时文章到点后自动刷新列表，且在无未保存修改时同步当前表单状态为 published', async () => {
    const scheduledPost = makePost({
      status: 'scheduled',
      published_at: '2026-06-29T10:00:10Z',
    })
    const publishedPost = makePost({
      status: 'published',
      published_at: '2026-06-29T10:00:10Z',
    })

    listAdminPostsMock
      .mockResolvedValueOnce({ items: [scheduledPost] })
      .mockResolvedValueOnce({ items: [publishedPost] })

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useAdminPostEditor(mockSession), {
      wrapper: createWrapper(queryClient),
    })

    await advanceAndFlush(0)

    expect(listAdminPostsMock).toHaveBeenCalledTimes(1)
    expect(result.current.posts[0]?.status).toBe('scheduled')

    act(() => {
      result.current.selectPost(scheduledPost)
    })

    expect(result.current.currentForm.status).toBe('scheduled')
    expect(result.current.hasUnsavedChanges).toBe(false)

    // 10 秒到期 + 1 秒缓冲 = 11 秒；前进 10 秒时不应触发
    await advanceAndFlush(10_000)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(1)

    // 再前进 1 秒触发自动刷新
    await advanceAndFlush(1_000)

    expect(listAdminPostsMock).toHaveBeenCalledTimes(2)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin-posts'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['public-posts'] })
    expect(result.current.selectedPost?.status).toBe('published')
    expect(result.current.currentForm.status).toBe('published')
    expect(result.current.hasUnsavedChanges).toBe(false)
  })

  it('管理员存在未保存编辑时，到点自动转正仅同步 status 而不覆盖标题与正文', async () => {
    const scheduledPost = makePost({
      status: 'scheduled',
      published_at: '2026-06-29T10:00:05Z',
    })
    const publishedPost = makePost({
      status: 'published',
      published_at: '2026-06-29T10:00:05Z',
    })

    listAdminPostsMock
      .mockResolvedValueOnce({ items: [scheduledPost] })
      .mockResolvedValueOnce({ items: [publishedPost] })

    const { result } = renderHook(() => useAdminPostEditor(mockSession), {
      wrapper: createWrapper(queryClient),
    })

    await advanceAndFlush(0)

    act(() => {
      result.current.selectPost(scheduledPost)
    })
    act(() => {
      result.current.updateForm('title', '用户编辑中的标题')
      result.current.updateForm('content_md', '用户编辑中的正文')
    })

    expect(result.current.hasUnsavedChanges).toBe(true)

    await advanceAndFlush(6_000)

    expect(listAdminPostsMock).toHaveBeenCalledTimes(2)
    expect(result.current.selectedPost?.status).toBe('published')
    expect(result.current.currentForm.status).toBe('published')
    expect(result.current.currentForm.title).toBe('用户编辑中的标题')
    expect(result.current.currentForm.content_md).toBe('用户编辑中的正文')
    expect(result.current.hasUnsavedChanges).toBe(true)
  })

  it('定时发布超过 1 小时上限时分段调度，直至真正到点转正', async () => {
    const scheduledPost = makePost({
      status: 'scheduled',
      published_at: '2026-06-29T11:30:00Z',
    })
    const publishedPost = makePost({
      status: 'published',
      published_at: '2026-06-29T11:30:00Z',
    })

    listAdminPostsMock
      .mockResolvedValueOnce({ items: [scheduledPost] })
      .mockResolvedValueOnce({ items: [scheduledPost] })
      .mockResolvedValueOnce({ items: [publishedPost] })

    const { result } = renderHook(() => useAdminPostEditor(mockSession), {
      wrapper: createWrapper(queryClient),
    })

    await advanceAndFlush(0)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(1)

    // 第一段等待被截断为 1 小时
    await advanceAndFlush(3_600_000)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(2)
    expect(result.current.posts[0]?.status).toBe('scheduled')

    // 剩余 30 分钟 + 1 秒缓冲
    await advanceAndFlush(1_801_000)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(3)
    expect(result.current.posts[0]?.status).toBe('published')
  })

  it('组件卸载时清理待执行的定时刷新计时器', async () => {
    const scheduledPost = makePost({
      status: 'scheduled',
      published_at: '2026-06-29T10:00:10Z',
    })
    listAdminPostsMock.mockResolvedValue({ items: [scheduledPost] })

    const { unmount } = renderHook(() => useAdminPostEditor(mockSession), {
      wrapper: createWrapper(queryClient),
    })

    await advanceAndFlush(0)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(1)

    unmount()

    await advanceAndFlush(20_000)
    expect(listAdminPostsMock).toHaveBeenCalledTimes(1)
  })
})
