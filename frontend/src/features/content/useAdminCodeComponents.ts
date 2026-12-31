import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'

import { invalidatePostCaches } from '../../app/queryInvalidation.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { usePagedItems } from '../../hooks/usePagedItems.ts'
import { hasAdminPermission } from '../auth/permissions.ts'
import {
  codeComponentFormSignature,
  codeComponentToForm,
  createEmptyCodeComponentForm,
  formatCodeComponentSaveError,
  normalizeCodeComponentForm,
  validateCodeComponentForm,
} from './codeComponentForm.ts'
import {
  createAdminCodeComponent,
  deleteAdminCodeComponent,
  listAdminCodeComponents,
  updateAdminCodeComponent,
} from './codeComponentsApi.ts'
import { EMBED_KEY_PATTERN } from './embedTypes.ts'

import type { AuthSession } from '../auth/session.ts'
import type {
  AdminCodeComponentItem,
  AdminCodeComponentListResponse,
  CodeComponentFormPayload,
  PostCodePayload,
} from './types.ts'

const emptyComponents: AdminCodeComponentItem[] = []
const LIST_PAGE_SIZE = 10

export function useAdminCodeComponents(session: AuthSession | null) {
  const queryClient = useQueryClient()
  const { notify } = useAdminFeedback()
  const [selectedId, setSelectedId] = useState<number | 'new'>('new')
  const [form, setForm] = useState<CodeComponentFormPayload | null>(null)
  const [workbenchEpoch, setWorkbenchEpoch] = useState(0)
  const [listPage, setListPage] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')

  const componentsQuery = useQuery({
    queryKey: ['admin-code-components'],
    queryFn: () => listAdminCodeComponents(),
  })
  const components = componentsQuery.data?.items ?? emptyComponents

  const categories = useMemo(() => {
    const unique = new Set<string>()
    for (const item of components) {
      const value = item.category?.trim()
      if (value) {
        unique.add(value)
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [components])

  const activeCategoryFilter =
    categoryFilter === 'all' || categories.includes(categoryFilter)
      ? categoryFilter
      : 'all'

  const filteredComponents = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return components.filter((item) => {
      if (
        activeCategoryFilter !== 'all' &&
        (item.category?.trim() ?? '') !== activeCategoryFilter
      ) {
        return false
      }
      if (!keyword) {
        return true
      }
      return (
        item.title.toLowerCase().includes(keyword) ||
        item.key.toLowerCase().includes(keyword) ||
        (item.description ?? '').toLowerCase().includes(keyword) ||
        (item.category ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [activeCategoryFilter, components, searchQuery])

  const { safePage: safeListPage, visibleItems: visibleComponents } =
    usePagedItems(filteredComponents, listPage, LIST_PAGE_SIZE)

  const selectedComponent = useMemo(
    () => components.find((item) => item.id === selectedId) ?? null,
    [components, selectedId],
  )
  const emptyDraft = useMemo(
    () => createEmptyCodeComponentForm(components),
    [components],
  )
  const currentForm = form ?? emptyDraft
  const savedForm = useMemo(
    () => (selectedComponent ? codeComponentToForm(selectedComponent) : null),
    [selectedComponent],
  )
  const otherKeys = useMemo(
    () =>
      components
        .filter((item) => item.id !== selectedComponent?.id)
        .map((item) => item.key),
    [components, selectedComponent?.id],
  )

  const canWrite =
    session !== null && hasAdminPermission(session.user, 'post:write')

  const hasUnsavedChanges = useMemo(() => {
    if (savedForm !== null) {
      return (
        codeComponentFormSignature(currentForm) !==
        codeComponentFormSignature(savedForm)
      )
    }
    if (form === null) {
      return false
    }
    return (
      codeComponentFormSignature(form) !==
      codeComponentFormSignature(emptyDraft)
    )
  }, [currentForm, emptyDraft, form, savedForm])

  const validationError = useMemo(
    () => validateCodeComponentForm(currentForm, otherKeys),
    [currentForm, otherKeys],
  )
  const trimmedKey = currentForm.key.trim()
  const isTitleMissing = currentForm.title.trim().length === 0
  const isKeyPatternValid = EMBED_KEY_PATTERN.test(trimmedKey)
  const isKeyDuplicate = useMemo(() => {
    if (!trimmedKey) {
      return false
    }
    const lower = trimmedKey.toLowerCase()
    return otherKeys.some((item) => item.trim().toLowerCase() === lower)
  }, [otherKeys, trimmedKey])

  const isBasicValid = validationError === null
  const canSave =
    canWrite &&
    isBasicValid &&
    (selectedComponent === null || hasUnsavedChanges)

  const saveMutation = useMutation({
    mutationFn: async (nextForm: CodeComponentFormPayload) => {
      if (!session || !canWrite) {
        throw new Error('当前账号没有代码组件写入权限')
      }
      const payload = normalizeCodeComponentForm(nextForm)
      const isEditing = selectedComponent !== null
      const saved = selectedComponent
        ? await updateAdminCodeComponent(
            selectedComponent.id,
            payload,
            session.csrfToken,
          )
        : await createAdminCodeComponent(payload, session.csrfToken)
      return { saved, isEditing }
    },
    onSuccess: ({ saved, isEditing }) => {
      queryClient.setQueryData<AdminCodeComponentListResponse>(
        ['admin-code-components'],
        (current) => upsertCodeComponentListItem(current, saved),
      )
      void invalidatePostCaches(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['admin-post-preview'] })
      setSelectedId(saved.id)
      setForm(codeComponentToForm(saved))
      notify(isEditing ? '组件更新已保存' : '共享组件已创建', 'success')
    },
    onError: (error) => {
      notify(formatCodeComponentSaveError(error), 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedComponent || !canWrite) {
        throw new Error('当前组件无法删除')
      }
      return deleteAdminCodeComponent(selectedComponent.id, session.csrfToken)
    },
    onSuccess: (removed) => {
      queryClient.setQueryData<AdminCodeComponentListResponse>(
        ['admin-code-components'],
        (current) => removeCodeComponentListItem(current, removed.id),
      )
      void invalidatePostCaches(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['admin-post-preview'] })
      setSelectedId('new')
      setForm(null)
      setWorkbenchEpoch((epoch) => epoch + 1)
      notify('共享组件已删除', 'info')
    },
    onError: (error) => {
      notify(error instanceof Error ? error.message : '删除失败', 'error')
    },
  })

  const selectComponent = useCallback((item: AdminCodeComponentItem) => {
    setSelectedId(item.id)
    setForm(codeComponentToForm(item))
    setWorkbenchEpoch((epoch) => epoch + 1)
  }, [])

  const startNewComponent = useCallback(() => {
    setSelectedId('new')
    setForm(null)
    setWorkbenchEpoch((epoch) => epoch + 1)
  }, [])

  const updateForm = useCallback(
    <Key extends keyof CodeComponentFormPayload>(
      key: Key,
      value: CodeComponentFormPayload[Key],
    ) => {
      setForm((current) => ({ ...(current ?? currentForm), [key]: value }))
    },
    [currentForm],
  )

  const updateCodePayload = useCallback(
    (payload: PostCodePayload) => {
      setForm((current) => ({ ...(current ?? currentForm), ...payload }))
    },
    [currentForm],
  )

  const saveCurrent = useCallback(() => {
    if (!canWrite || saveMutation.isPending) {
      return
    }
    if (!isBasicValid) {
      notify(validationError ?? '请先完善组件信息', 'warning')
      return
    }
    saveMutation.mutate(currentForm)
  }, [canWrite, currentForm, isBasicValid, notify, saveMutation, validationError])

  return {
    canSave,
    canWrite,
    categories,
    categoryFilter: activeCategoryFilter,
    components,
    currentForm,
    deleteMutation,
    filteredComponents,
    hasUnsavedChanges,
    isBasicValid,
    isError: componentsQuery.isError,
    isKeyDuplicate,
    isKeyPatternValid,
    isLoading: componentsQuery.isLoading,
    isTitleMissing,
    listPageSize: LIST_PAGE_SIZE,
    safeListPage,
    saveCurrent,
    saveMutation,
    searchQuery,
    selectComponent,
    selectedComponent,
    setCategoryFilter: (value: string) => {
      setCategoryFilter(value)
      setListPage(0)
    },
    setListPage,
    setSearchQuery: (value: string) => {
      setSearchQuery(value)
      setListPage(0)
    },
    startNewComponent,
    updateCodePayload,
    updateForm,
    validationError,
    visibleComponents,
    workbenchEpoch,
  }
}

export function upsertCodeComponentListItem(
  current: AdminCodeComponentListResponse | undefined,
  item: AdminCodeComponentItem,
): AdminCodeComponentListResponse {
  if (!current) {
    return { items: [item] }
  }
  const exists = current.items.some((entry) => entry.id === item.id)
  if (!exists) {
    return { ...current, items: [item, ...current.items] }
  }
  return {
    ...current,
    items: current.items.map((entry) => (entry.id === item.id ? item : entry)),
  }
}

function removeCodeComponentListItem(
  current: AdminCodeComponentListResponse | undefined,
  componentId: number,
): AdminCodeComponentListResponse {
  if (!current) {
    return { items: [] }
  }
  return {
    ...current,
    items: current.items.filter((entry) => entry.id !== componentId),
  }
}
