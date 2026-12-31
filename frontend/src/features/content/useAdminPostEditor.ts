import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { invalidatePostCaches } from '../../app/queryInvalidation.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { usePagedItems } from '../../hooks/usePagedItems.ts'
import { hasAdminPermission } from '../auth/permissions.ts'
import {
  createAdminPost,
  deleteAdminPost,
  listAdminPosts,
  previewAdminPost,
  publishAdminPost,
  updateAdminPost,
} from './api.ts'
import { createEmptyCodePayload } from './embedTypes.ts'
import {
  createEmptyPostForm,
  formatPostSaveError,
  formToPreviewInput,
  isCodePayloadEmpty,
  normalizePostForm,
  postToForm,
  postToPreviewInput,
  validatePostForm,
  validatePostPreview,
} from './postForm.ts'
import {
  computeScheduledRefreshDelayMs,
  findNextScheduledPublishAt,
  syncAutoPublishedFormStatus,
} from './scheduledRefresh.ts'

import type { AuthSession } from '../auth/session.ts'
import type {
  AdminPostItem,
  AdminPostListResponse,
  ContentStatus,
  PostContentMode,
  PostFormPayload,
  PostPreviewPayload,
  PostPreviewResponse,
} from './types.ts'

const emptyPosts: AdminPostItem[] = []
const LIST_PAGE_SIZE = 10

export type PostStatusFilter = 'all' | ContentStatus

export function useAdminPostEditor(
  session: AuthSession | null,
  initialStatusFilter: PostStatusFilter = 'all',
) {
  const queryClient = useQueryClient()
  const { notify } = useAdminFeedback()
  const [selectedId, setSelectedId] = useState<number | 'new'>('new')
  const [form, setForm] = useState<PostFormPayload | null>(null)
  const [previewInput, setPreviewInput] = useState<PostPreviewPayload | null>(
    null,
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [listPage, setListPage] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] =
    useState<PostStatusFilter>(initialStatusFilter)
  const [isPreviewOpen, setPreviewOpen] = useState(false)

  const postsQuery = useQuery({
    queryKey: ['admin-posts'],
    queryFn: listAdminPosts,
  })
  const posts = postsQuery.data?.items ?? emptyPosts
  const postsDataUpdatedAt = postsQuery.dataUpdatedAt
  const nextScheduledAt = useMemo(
    () => findNextScheduledPublishAt(posts),
    [posts],
  )

  useEffect(() => {
    if (nextScheduledAt === null) {
      return
    }
    const delayMs = computeScheduledRefreshDelayMs(
      nextScheduledAt,
      Math.max(Date.now(), postsDataUpdatedAt),
    )
    if (delayMs === null) {
      return
    }

    const timer = window.setTimeout(() => {
      // invalidatePostCaches 已包含 ['admin-posts'] 与前台文章相关缓存，避免重复失效触发两次请求
      void invalidatePostCaches(queryClient)
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [nextScheduledAt, postsDataUpdatedAt, queryClient])

  const filteredPosts = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return posts.filter((post) => {
      if (statusFilter !== 'all' && post.status !== statusFilter) {
        return false
      }
      if (!keyword) {
        return true
      }
      return (
        post.title.toLowerCase().includes(keyword) ||
        post.slug.toLowerCase().includes(keyword) ||
        post.category_names.some((name) => name.toLowerCase().includes(keyword)) ||
        post.tag_names.some((name) => name.toLowerCase().includes(keyword))
      )
    })
  }, [posts, searchQuery, statusFilter])

  const { safePage: safeListPage, visibleItems: visiblePosts } = usePagedItems(
    filteredPosts,
    listPage,
    LIST_PAGE_SIZE,
  )
  const selectedPost = useMemo(
    () => posts.find((post) => post.id === selectedId) ?? null,
    [posts, selectedId],
  )
  const emptyDraft = useMemo(() => createEmptyPostForm(posts), [posts])
  const syncedForm = useMemo(
    () => syncAutoPublishedFormStatus(form, selectedPost),
    [form, selectedPost],
  )
  const currentForm = syncedForm ?? emptyDraft
  const savedForm = useMemo(
    () => (selectedPost ? postToForm(selectedPost) : null),
    [selectedPost],
  )
  const canWrite =
    session !== null && hasAdminPermission(session.user, 'post:write')
  const canPublish =
    session !== null && hasAdminPermission(session.user, 'post:publish')
  const hasUnsavedChanges = useMemo(() => {
    if (savedForm !== null) {
      return postFormSignature(currentForm) !== postFormSignature(savedForm)
    }
    if (form === null) {
      return false
    }
    return (
      form.title.trim().length > 0 ||
      form.content_mode !== 'markdown' ||
      form.content_md.trim().length > 0 ||
      form.embeds.length > 0 ||
      !isCodePayloadEmpty(form.raw_doc) ||
      (form.summary ?? '').trim().length > 0 ||
      form.cover_file_id !== null ||
      form.category_names.length > 0 ||
      form.tag_names.length > 0
    )
  }, [currentForm, form, savedForm])

  const validationError = useMemo(
    () => validatePostForm(currentForm),
    [currentForm],
  )
  const isBasicValid = validationError === null

  const canSave = canWrite && isBasicValid && (selectedPost === null || hasUnsavedChanges)
  const canSaveDraft = canWrite && isBasicValid
  const canPublishNow =
    canWrite &&
    canPublish &&
    isBasicValid &&
    (selectedPost === null ||
      selectedPost.status !== 'published' ||
      hasUnsavedChanges)
  const previewValidationError = useMemo(
    () => validatePostPreview(currentForm),
    [currentForm],
  )
  const canPreview =
    session !== null && canWrite && previewValidationError === null

  const {
    slug: previewSlug,
    content_mode: previewContentMode,
    content_md: previewContentMd,
    embeds: previewEmbeds,
    raw_doc: previewRawDoc,
  } = currentForm
  const livePreviewPayload = useMemo(
    () =>
      formToPreviewInput({
        slug: previewSlug,
        content_mode: previewContentMode,
        content_md: previewContentMd,
        embeds: previewEmbeds,
        raw_doc: previewRawDoc,
      }),
    [
      previewSlug,
      previewContentMode,
      previewContentMd,
      previewEmbeds,
      previewRawDoc,
    ],
  )
  const previewInputKey = useMemo(
    () => (previewInput ? JSON.stringify(previewInput) : null),
    [previewInput],
  )

  const previewQuery = useQuery({
    queryKey: ['admin-post-preview', previewInputKey],
    queryFn: () => {
      if (!session || !previewInput) {
        throw new Error('预览参数不足')
      }
      return previewAdminPost(previewInput, session.csrfToken)
    },
    enabled:
      isPreviewOpen &&
      session !== null &&
      canWrite &&
      canPreview &&
      previewInput !== null,
    staleTime: 10_000,
  })

  const previewResult: PostPreviewResponse | null = useMemo(() => {
    if (canPreview && previewQuery.data) {
      return previewQuery.data
    }
    if (!canPreview && selectedPost) {
      return {
        content_mode: selectedPost.content_mode ?? 'markdown',
        content_html: selectedPost.content_html,
        embeds: selectedPost.embeds ?? [],
        raw_doc: selectedPost.raw_doc ?? null,
      }
    }
    return null
  }, [canPreview, previewQuery.data, selectedPost])
  const previewHtml = previewResult?.content_html ?? ''

  useEffect(() => {
    if (!isPreviewOpen || !canPreview) {
      return
    }

    const timer = window.setTimeout(() => {
      setPreviewInput(livePreviewPayload)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [canPreview, isPreviewOpen, livePreviewPayload])

  const saveMutation = useMutation({
    mutationFn: async ({
      nextForm,
      successMessage,
    }: {
      nextForm: PostFormPayload
      successMessage: string
    }) => {
      if (!session || !canWrite) {
        throw new Error('当前账号没有文章写入权限')
      }

      const payload = normalizePostForm(nextForm)
      const post = selectedPost
        ? await updateAdminPost(selectedPost.id, payload, session.csrfToken)
        : await createAdminPost(payload, session.csrfToken)
      return { post, successMessage }
    },
    onSuccess: ({ post, successMessage }) => {
      queryClient.setQueryData<AdminPostListResponse>(
        ['admin-posts'],
        (current) => upsertPostListItem(current, post),
      )
      void invalidatePostCaches(queryClient)
      setSelectedId(post.id)
      setForm(postToForm(post))
      setPreviewInput(postToPreviewInput(post))
      setNotice(successMessage)
      notify(successMessage, 'success')
    },
    onError: (error) => {
      const message = formatPostSaveError(error)
      setNotice(message)
      notify(message, 'error')
    },
  })

  const publishMutation = useMutation({
    mutationFn: async (draftForm: PostFormPayload) => {
      if (!session || !canWrite || !canPublish) {
        throw new Error('当前账号没有发布文章的权限')
      }
      let targetPost = selectedPost
      if (!targetPost || hasUnsavedChanges || targetPost.status === 'scheduled') {
        const payload = normalizePostForm({
          ...draftForm,
          status: targetPost?.status === 'published' ? 'published' : 'draft',
          published_at:
            targetPost?.status === 'published' ? draftForm.published_at : null,
        })
        targetPost = targetPost
          ? await updateAdminPost(targetPost.id, payload, session.csrfToken)
          : await createAdminPost(payload, session.csrfToken)
      }
      if (targetPost.status === 'published') {
        return targetPost
      }
      return publishAdminPost(targetPost.id, session.csrfToken)
    },
    onSuccess: (post) => {
      queryClient.setQueryData<AdminPostListResponse>(
        ['admin-posts'],
        (current) => upsertPostListItem(current, post),
      )
      void invalidatePostCaches(queryClient)
      setSelectedId(post.id)
      setForm(postToForm(post))
      setPreviewInput(postToPreviewInput(post))
      setNotice('文章已发布')
      notify('文章已发布', 'success')
    },
    onError: (error) => {
      const message = formatPostSaveError(error)
      setNotice(message)
      notify(message, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedPost || !canWrite) {
        throw new Error('当前文章无法删除')
      }
      return deleteAdminPost(selectedPost.id, session.csrfToken)
    },
    onSuccess: (post) => {
      queryClient.setQueryData<AdminPostListResponse>(
        ['admin-posts'],
        (current) => removePostListItem(current, post.id),
      )
      void invalidatePostCaches(queryClient)
      startNewPost()
      setNotice('文章已删除')
      notify('文章已删除', 'info')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '删除失败'
      setNotice(message)
      notify(message, 'error')
    },
  })

  function selectPost(post: AdminPostItem) {
    setSelectedId(post.id)
    setForm(postToForm(post))
    setPreviewInput(postToPreviewInput(post))
    setPreviewOpen(false)
    setNotice(null)
  }

  function startNewPost() {
    setSelectedId('new')
    setForm(null)
    setPreviewInput(null)
    setPreviewOpen(false)
    setNotice(null)
  }

  function setContentMode(mode: PostContentMode) {
    setForm((current) => {
      const base =
        syncAutoPublishedFormStatus(current, selectedPost) ?? currentForm
      if (base.content_mode === mode) {
        return base
      }
      if (mode === 'html') {
        return {
          ...base,
          content_mode: 'html',
          raw_doc: base.raw_doc ?? createEmptyCodePayload(),
        }
      }
      return {
        ...base,
        content_mode: 'markdown',
      }
    })
  }

  function updateForm<Key extends keyof PostFormPayload>(
    key: Key,
    value: PostFormPayload[Key],
  ) {
    if (key === 'content_mode') {
      setContentMode(value as PostContentMode)
      return
    }
    setForm((current) => ({
      ...(syncAutoPublishedFormStatus(current, selectedPost) ?? currentForm),
      [key]: value,
    }))
  }

  function saveCurrent() {
    if (!canWrite || saveMutation.isPending || publishMutation.isPending) {
      return
    }
    if (!isBasicValid) {
      notify(validationError ?? '请先填写标题、合法的 Slug 以及正文内容', 'warning')
      return
    }
    const status: ContentStatus = selectedPost ? selectedPost.status : 'draft'
    const nextForm: PostFormPayload = {
      ...currentForm,
      status,
      published_at:
        status === 'scheduled' || status === 'published'
          ? currentForm.published_at
          : null,
    }
    setForm(nextForm)
    saveMutation.mutate({
      nextForm,
      successMessage: status === 'published' ? '文章更新已保存' : '草稿已保存',
    })
  }

  function saveAsDraft() {
    if (!canWrite || saveMutation.isPending || publishMutation.isPending) {
      return
    }
    if (!isBasicValid) {
      notify(validationError ?? '请先填写标题、合法的 Slug 以及正文内容', 'warning')
      return
    }
    const draftForm: PostFormPayload = {
      ...currentForm,
      status: 'draft',
      published_at: null,
    }
    setForm(draftForm)
    saveMutation.mutate({
      nextForm: draftForm,
      successMessage:
        selectedPost?.status === 'published' ? '已退回为草稿' : '草稿已保存',
    })
  }

  function schedulePost(publishedAt: string) {
    if (!canWrite || saveMutation.isPending || publishMutation.isPending) {
      return
    }
    if (!isBasicValid) {
      notify(validationError ?? '请先填写标题、合法的 Slug 以及正文内容', 'warning')
      return
    }
    if (!publishedAt.trim()) {
      notify('请选择定时发布时间', 'warning')
      return
    }
    const scheduledForm: PostFormPayload = {
      ...currentForm,
      status: 'scheduled',
      published_at: publishedAt,
    }
    setForm(scheduledForm)
    saveMutation.mutate({
      nextForm: scheduledForm,
      successMessage: '已设定定时发布',
    })
  }

  function publishNow() {
    if (!canPublishNow || saveMutation.isPending || publishMutation.isPending) {
      return
    }
    publishMutation.mutate(currentForm)
  }

  function openPostPreview() {
    if (canPreview) {
      setPreviewInput(livePreviewPayload)
    }
    setPreviewOpen(true)
  }

  return {
    canPreview,
    canPublish,
    canPublishNow,
    canSave,
    canSaveDraft,
    canWrite,
    currentForm,
    deleteMutation,
    filteredPosts,
    hasUnsavedChanges,
    isBasicValid,
    isError: postsQuery.isError,
    isLoading: postsQuery.isLoading,
    isPreviewOpen,
    listPageSize: LIST_PAGE_SIZE,
    notice,
    openPostPreview,
    posts,
    previewHtml,
    previewQuery,
    previewResult,
    publishMutation,
    publishNow,
    safeListPage,
    saveAsDraft,
    saveCurrent,
    saveMutation,
    schedulePost,
    searchQuery,
    selectedPost,
    selectPost,
    setContentMode,
    setListPage,
    setPreviewOpen,
    setSearchQuery: (value: string) => {
      setSearchQuery(value)
      setListPage(0)
    },
    setStatusFilter: (value: PostStatusFilter) => {
      setStatusFilter(value)
      setListPage(0)
    },
    startNewPost,
    statusFilter,
    updateForm,
    validationError,
    visiblePosts,
  }
}

function postFormSignature(form: PostFormPayload): string {
  const comparableRawDoc =
    form.content_mode === 'markdown' && isCodePayloadEmpty(form.raw_doc)
      ? null
      : form.raw_doc
  return JSON.stringify({
    ...form,
    embeds: form.embeds.map((item) => ({
      ...item,
      external_styles: [...item.external_styles],
      external_scripts: [...item.external_scripts],
    })),
    raw_doc: comparableRawDoc
      ? {
          ...comparableRawDoc,
          external_styles: [...comparableRawDoc.external_styles],
          external_scripts: [...comparableRawDoc.external_scripts],
        }
      : null,
    category_names: [...form.category_names],
    tag_names: [...form.tag_names],
  })
}

function upsertPostListItem(
  current: AdminPostListResponse | undefined,
  post: AdminPostItem,
): AdminPostListResponse {
  if (!current) {
    return { items: [post] }
  }
  const existingIndex = current.items.findIndex((item) => item.id === post.id)
  if (existingIndex === -1) {
    return { ...current, items: [post, ...current.items] }
  }
  return {
    ...current,
    items: current.items.map((item) => (item.id === post.id ? post : item)),
  }
}

function removePostListItem(
  current: AdminPostListResponse | undefined,
  postId: number,
): AdminPostListResponse {
  if (!current) {
    return { items: [] }
  }
  return {
    ...current,
    items: current.items.filter((item) => item.id !== postId),
  }
}
