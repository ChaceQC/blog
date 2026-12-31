import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Blocks, ExternalLink, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { invalidatePostCaches } from '../../app/queryInvalidation.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { useAuth } from '../auth/useAuth.ts'
import {
  codeComponentToEmbedBlock,
  embedBlockToCodeComponentForm,
  formatCodeComponentSaveError,
} from './codeComponentForm.ts'
import {
  createAdminCodeComponent,
  listAdminCodeComponents,
} from './codeComponentsApi.ts'
import {
  buildDuplicateEmbedKey,
  createEmptyEmbedBlock,
} from './embedTypes.ts'
import { MAX_POST_EMBEDS } from './postForm.ts'
import { PostEmbedsLocalTab } from './PostEmbedsLocalTab.tsx'
import { PostEmbedsSharedTab } from './PostEmbedsSharedTab.tsx'
import { upsertCodeComponentListItem } from './useAdminCodeComponents.ts'

import type {
  AdminCodeComponentItem,
  AdminCodeComponentListResponse,
  PostEmbedBlock,
} from './types.ts'

export type PostEmbedsDrawerProps = {
  isOpen: boolean
  onClose: () => void
  embeds: PostEmbedBlock[]
  contentMd: string
  canWrite?: boolean
  disabled?: boolean
  onChangeEmbeds: (next: PostEmbedBlock[]) => void
  onInsertPlaceholder: (
    key: string,
    options?: { fromShared?: boolean },
  ) => void
  onRenameKeyInMarkdown?: (oldKey: string, newKey: string) => void
}

type DrawerTab = 'local' | 'shared'
type RenameTrack = { index: number; originKey: string }

const emptySharedComponents: AdminCodeComponentItem[] = []

export function PostEmbedsDrawer({
  isOpen,
  onClose,
  embeds,
  contentMd,
  canWrite,
  disabled = false,
  onChangeEmbeds,
  onInsertPlaceholder,
  onRenameKeyInMarkdown,
}: PostEmbedsDrawerProps) {
  const titleId = useId()
  const drawerRef = useRef<HTMLElement>(null)
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { notify } = useAdminFeedback()

  const [activeTab, setActiveTab] = useState<DrawerTab>('local')
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectionEpoch, setSelectionEpoch] = useState(0)
  const [renameTrack, setRenameTrack] = useState<RenameTrack | null>(null)

  const allowWrite = (canWrite ?? !disabled) && !disabled && session !== null

  const sharedComponentsQuery = useQuery({
    queryKey: ['admin-code-components'],
    queryFn: () => listAdminCodeComponents(),
    enabled: isOpen,
    staleTime: 30_000,
  })
  const sharedComponents =
    sharedComponentsQuery.data?.items ?? emptySharedComponents

  const localKeySet = useMemo(
    () =>
      new Set(
        embeds
          .map((item) => item.key.trim().toLowerCase())
          .filter((key) => key.length > 0),
      ),
    [embeds],
  )
  const sharedKeySet = useMemo(
    () =>
      new Set(sharedComponents.map((item) => item.key.trim().toLowerCase())),
    [sharedComponents],
  )

  const saveToSharedMutation = useMutation({
    mutationFn: async (block: PostEmbedBlock) => {
      if (!session || !allowWrite) {
        throw new Error('当前账号没有代码组件写入权限')
      }
      return createAdminCodeComponent(
        embedBlockToCodeComponentForm(block),
        session.csrfToken,
      )
    },
    onSuccess: (created) => {
      queryClient.setQueryData<AdminCodeComponentListResponse>(
        ['admin-code-components'],
        (current) => upsertCodeComponentListItem(current, created),
      )
      void invalidatePostCaches(queryClient)
      notify('已保存到共享组件库', 'success')
    },
    onError: (error) => {
      notify(formatCodeComponentSaveError(error), 'error')
    },
  })

  const handleClose = useCallback(() => {
    setRenameTrack(null)
    onClose()
  }, [onClose])

  useEffect(() => {
    if (!isOpen) {
      return
    }
    const previousActive = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusTimer = window.requestAnimationFrame(() => {
      drawerRef.current?.focus()
    })
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        handleClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousActive?.focus?.()
    }
  }, [handleClose, isOpen])

  if (!isOpen) {
    return null
  }

  const safeActiveIndex =
    embeds.length === 0 ? -1 : Math.min(activeIndex, embeds.length - 1)
  const activeBlock = safeActiveIndex >= 0 ? embeds[safeActiveIndex] : null
  const activeOriginKey =
    renameTrack && renameTrack.index === safeActiveIndex
      ? renameTrack.originKey
      : ''

  function selectEmbed(index: number) {
    if (index === safeActiveIndex) {
      return
    }
    setActiveIndex(index)
    setSelectionEpoch((epoch) => epoch + 1)
    setRenameTrack(null)
  }

  function handleCreateEmbed() {
    if (disabled || embeds.length >= MAX_POST_EMBEDS) {
      return
    }
    const created = createEmptyEmbedBlock(embeds.map((item) => item.key))
    onChangeEmbeds([...embeds, created])
    setActiveTab('local')
    setActiveIndex(embeds.length)
    setSelectionEpoch((epoch) => epoch + 1)
    setRenameTrack(null)
  }

  function handleDuplicateEmbed(index: number) {
    if (disabled || embeds.length >= MAX_POST_EMBEDS) {
      return
    }
    const source = embeds[index]
    const nextKey = buildDuplicateEmbedKey(
      source.key,
      embeds.map((item) => item.key.trim()),
    )
    const copy: PostEmbedBlock = {
      ...source,
      key: nextKey,
      title: `${source.title.trim() || '代码组件'} 副本`,
      external_styles: [...source.external_styles],
      external_scripts: [...source.external_scripts],
    }
    onChangeEmbeds([
      ...embeds.slice(0, index + 1),
      copy,
      ...embeds.slice(index + 1),
    ])
    setActiveIndex(index + 1)
    setSelectionEpoch((epoch) => epoch + 1)
    setRenameTrack(null)
  }

  function handleDeleteEmbed(index: number) {
    if (disabled) {
      return
    }
    const next = embeds.filter((_, idx) => idx !== index)
    onChangeEmbeds(next)
    if (next.length === 0) {
      setActiveIndex(0)
    } else if (index < safeActiveIndex) {
      setActiveIndex(safeActiveIndex - 1)
    } else if (index === safeActiveIndex) {
      setActiveIndex(Math.min(index, next.length - 1))
    }
    setSelectionEpoch((epoch) => epoch + 1)
    setRenameTrack(null)
  }

  function updateActiveBlock(patch: Partial<PostEmbedBlock>) {
    if (disabled || safeActiveIndex < 0) {
      return
    }
    onChangeEmbeds(
      embeds.map((item, idx) =>
        idx === safeActiveIndex ? { ...item, ...patch } : item,
      ),
    )
  }

  function handleKeyInputChange(nextKey: string) {
    if (disabled || !activeBlock || safeActiveIndex < 0) {
      return
    }
    if (!renameTrack || renameTrack.index !== safeActiveIndex) {
      setRenameTrack({
        index: safeActiveIndex,
        originKey: activeBlock.key.trim(),
      })
    }
    updateActiveBlock({ key: nextKey })
  }

  function handleSyncRename() {
    if (!onRenameKeyInMarkdown || !activeOriginKey || !activeBlock) {
      return
    }
    onRenameKeyInMarkdown(activeOriginKey, activeBlock.key.trim())
    setRenameTrack(null)
  }

  function handleSaveActiveToShared(
    block: PostEmbedBlock,
    validationError: string | null,
    isKeyDuplicate: boolean,
  ) {
    if (!allowWrite || saveToSharedMutation.isPending) {
      return
    }
    if (isKeyDuplicate) {
      notify('当前组件标识与本文其他组件重复，请先修改', 'warning')
      return
    }
    if (validationError) {
      notify(validationError, 'warning')
      return
    }
    const trimmedKey = block.key.trim()
    if (sharedKeySet.has(trimmedKey.toLowerCase())) {
      notify(
        `共享组件库中已存在标识「${trimmedKey}」，建议先修改当前组件标识后再存入`,
        'error',
      )
      return
    }
    saveToSharedMutation.mutate(block)
  }

  function handleCopySharedToPost(item: AdminCodeComponentItem) {
    if (disabled || embeds.length >= MAX_POST_EMBEDS) {
      notify(`单篇文章最多支持 ${MAX_POST_EMBEDS} 个本文组件`, 'warning')
      return
    }
    const copied = codeComponentToEmbedBlock(
      item,
      embeds.map((entry) => entry.key),
    )
    onChangeEmbeds([...embeds, copied])
    setActiveTab('local')
    setActiveIndex(embeds.length)
    setSelectionEpoch((epoch) => epoch + 1)
    setRenameTrack(null)
    if (copied.key !== item.key) {
      notify(
        `已复制到本文组件（原标识冲突，已自动命名为 ${copied.key}）`,
        'success',
      )
    } else {
      notify(`已复制「${item.title}」到本文组件，可独立修改`, 'success')
    }
  }

  return createPortal(
    <div
      className="embeds-drawer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose()
        }
      }}
      role="presentation"
    >
      <section
        aria-labelledby={titleId}
        aria-modal="true"
        className="embeds-drawer"
        ref={drawerRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="embeds-drawer__header">
          <div className="embeds-drawer__title-group">
            <div className="embeds-drawer__title-row">
              <Blocks size={18} strokeWidth={1.8} aria-hidden="true" />
              <h2 id={titleId}>代码组件库</h2>
              <span className="embeds-drawer__count">
                本文 {embeds.length} / {MAX_POST_EMBEDS}
              </span>
            </div>
            <small>
              在 Markdown 正文中使用 <code>::embed[标识]</code>{' '}
              嵌入本文私有组件或跨文章共享组件
            </small>
          </div>
          <div className="embeds-drawer__header-actions">
            <button
              className="text-button text-button--sm"
              disabled={disabled || embeds.length >= MAX_POST_EMBEDS}
              onClick={handleCreateEmbed}
              type="button"
            >
              <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
              新建本文组件
            </button>
            <button
              aria-label="关闭代码组件抽屉"
              className="icon-button"
              onClick={handleClose}
              type="button"
            >
              <X size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="embeds-drawer__subbar">
          <div
            aria-label="切换本文组件与共享组件库"
            className="admin-tabs embeds-drawer__mode-tabs"
            role="tablist"
          >
            <button
              aria-selected={activeTab === 'local'}
              className={
                activeTab === 'local' ? 'admin-tab active' : 'admin-tab'
              }
              onClick={() => setActiveTab('local')}
              role="tab"
              type="button"
            >
              {`本文组件 (${embeds.length})`}
            </button>
            <button
              aria-selected={activeTab === 'shared'}
              className={
                activeTab === 'shared' ? 'admin-tab active' : 'admin-tab'
              }
              onClick={() => setActiveTab('shared')}
              role="tab"
              type="button"
            >
              {`共享组件库 (${sharedComponents.length})`}
            </button>
          </div>

          <Link
            className="text-button text-button--ghost text-button--sm embeds-drawer__manage-link"
            onClick={handleClose}
            to="/admin/components"
          >
            <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
            前往组件库管理
          </Link>
        </div>

        {activeTab === 'shared' ? (
          <PostEmbedsSharedTab
            contentMd={contentMd}
            disabled={disabled}
            isError={sharedComponentsQuery.isError}
            isLoading={sharedComponentsQuery.isLoading}
            items={sharedComponents}
            localEmbedsCount={embeds.length}
            localKeys={localKeySet}
            onClose={handleClose}
            onCopyToPost={handleCopySharedToPost}
            onDirectReference={(item) =>
              onInsertPlaceholder(item.key, { fromShared: true })
            }
          />
        ) : (
          <PostEmbedsLocalTab
            activeOriginKey={activeOriginKey}
            allowWrite={allowWrite}
            contentMd={contentMd}
            disabled={disabled}
            embeds={embeds}
            isSavingToShared={saveToSharedMutation.isPending}
            onCreateEmbed={handleCreateEmbed}
            onDeleteEmbed={handleDeleteEmbed}
            onDuplicateEmbed={handleDuplicateEmbed}
            onInsertPlaceholder={onInsertPlaceholder}
            onKeyInputChange={handleKeyInputChange}
            onSaveActiveToShared={handleSaveActiveToShared}
            onSelectEmbed={selectEmbed}
            onSyncRename={onRenameKeyInMarkdown ? handleSyncRename : undefined}
            onUpdateActiveBlock={updateActiveBlock}
            safeActiveIndex={safeActiveIndex}
            selectionEpoch={selectionEpoch}
          />
        )}
      </section>
    </div>,
    document.body,
  )
}
