import {
  AlertTriangle,
  Blocks,
  CopyPlus,
  CornerDownLeft,
  ExternalLink,
  Search,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { CodeEmbedFrame } from '../../components/CodeEmbedFrame.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { countEmbedReferences } from './embedTypes.ts'
import { isCodePayloadEmpty, MAX_POST_EMBEDS } from './postForm.ts'

import type { AdminCodeComponentItem } from './types.ts'

export type PostEmbedsSharedTabProps = {
  items: AdminCodeComponentItem[]
  isLoading: boolean
  isError: boolean
  contentMd: string
  localKeys: Set<string>
  localEmbedsCount: number
  disabled: boolean
  onClose: () => void
  onDirectReference: (item: AdminCodeComponentItem) => void
  onCopyToPost: (item: AdminCodeComponentItem) => void
}

export function PostEmbedsSharedTab({
  items,
  isLoading,
  isError,
  contentMd,
  localKeys,
  localEmbedsCount,
  disabled,
  onClose,
  onDirectReference,
  onCopyToPost,
}: PostEmbedsSharedTabProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const categories = useMemo(() => {
    const unique = new Set<string>()
    for (const item of items) {
      const value = item.category?.trim()
      if (value) {
        unique.add(value)
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [items])

  const activeCategory =
    categoryFilter === 'all' || categories.includes(categoryFilter)
      ? categoryFilter
      : 'all'

  const filteredItems = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      if (
        activeCategory !== 'all' &&
        (item.category?.trim() ?? '') !== activeCategory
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
  }, [activeCategory, items, searchQuery])

  const selectedShared = useMemo(() => {
    if (filteredItems.length === 0) {
      return null
    }
    return (
      filteredItems.find((item) => item.id === selectedId) ?? filteredItems[0]
    )
  }, [filteredItems, selectedId])

  const canCopyToPost = !disabled && localEmbedsCount < MAX_POST_EMBEDS

  function getSharedItemStatus(item: AdminCodeComponentItem): {
    label: string
    tone: 'warning' | 'published' | 'neutral'
    isOverridden: boolean
  } {
    const isOverridden = localKeys.has(item.key.trim().toLowerCase())
    if (isOverridden) {
      return {
        label: '已被本文覆盖',
        tone: 'warning',
        isOverridden: true,
      }
    }
    if (countEmbedReferences(contentMd, item.key) > 0) {
      return {
        label: '已引用(共享)',
        tone: 'published',
        isOverridden: false,
      }
    }
    return {
      label: '可引用',
      tone: 'neutral',
      isOverridden: false,
    }
  }

  const selectedStatus = selectedShared
    ? getSharedItemStatus(selectedShared)
    : null
  const previewIsEmpty = selectedShared
    ? isCodePayloadEmpty(selectedShared)
    : true

  return (
    <div className="embeds-drawer__body">
      <aside
        aria-label="全局共享代码组件"
        className="embeds-drawer__sidebar embeds-drawer__sidebar--shared"
      >
        <div className="embeds-drawer__shared-filters">
          <label className="admin-search admin-search--compact embeds-drawer__search">
            <Search size={15} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索共享组件标题、标识或分类"
              value={searchQuery}
            />
          </label>

          {categories.length > 0 ? (
            <div
              aria-label="按分类筛选共享组件"
              className="admin-filter-chips"
              role="tablist"
            >
              <button
                aria-selected={activeCategory === 'all'}
                className={
                  activeCategory === 'all' ? 'admin-chip active' : 'admin-chip'
                }
                onClick={() => setCategoryFilter('all')}
                role="tab"
                type="button"
              >
                全部
              </button>
              {categories.map((category) => (
                <button
                  aria-selected={activeCategory === category}
                  className={
                    activeCategory === category
                      ? 'admin-chip active'
                      : 'admin-chip'
                  }
                  key={category}
                  onClick={() => setCategoryFilter(category)}
                  role="tab"
                  type="button"
                >
                  {category}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="embeds-drawer__empty-list">
            <p>正在加载共享组件库…</p>
          </div>
        ) : isError ? (
          <div className="embeds-drawer__empty-list">
            <p className="form-error">共享组件库加载失败，请稍后重试。</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="embeds-drawer__empty-list">
            <p>
              {items.length === 0
                ? '共享组件库中还没有组件。你可以先在本文创建并存入共享库，或前往组件库统一维护。'
                : '没有符合当前筛选条件的共享组件。'}
            </p>
            <Link
              className="text-button text-button--secondary text-button--sm"
              onClick={onClose}
              to="/admin/components"
            >
              <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
              前往组件库管理
            </Link>
          </div>
        ) : (
          <div className="embeds-drawer__list">
            {filteredItems.map((item) => {
              const status = getSharedItemStatus(item)
              const isActive = item.id === selectedShared?.id
              return (
                <div
                  className={
                    isActive
                      ? 'embeds-drawer__item active'
                      : 'embeds-drawer__item'
                  }
                  key={item.id}
                >
                  <button
                    className="embeds-drawer__item-select"
                    onClick={() => setSelectedId(item.id)}
                    type="button"
                  >
                    <div className="embeds-drawer__item-head">
                      <strong>{item.title}</strong>
                      <StatusBadge tone={status.tone}>
                        {status.label}
                      </StatusBadge>
                    </div>
                    <div className="embeds-drawer__item-meta-line">
                      <code>::embed[{item.key}]</code>
                      {item.category ? (
                        <span className="code-component-tag">
                          {item.category}
                        </span>
                      ) : null}
                    </div>
                  </button>

                  <div className="embeds-drawer__item-actions embeds-drawer__item-actions--shared">
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      disabled={disabled}
                      onClick={() => onDirectReference(item)}
                      title="直接向正文光标处插入共享组件占位符"
                      type="button"
                    >
                      <CornerDownLeft
                        size={13}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      直接引用
                    </button>
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      disabled={!canCopyToPost}
                      onClick={() => onCopyToPost(item)}
                      title={
                        localEmbedsCount >= MAX_POST_EMBEDS
                          ? `单篇文章最多支持 ${MAX_POST_EMBEDS} 个本文组件`
                          : '深拷贝一份到本文组件以便独立定制'
                      }
                      type="button"
                    >
                      <CopyPlus
                        size={13}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      复制到本文
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </aside>

      <main className="embeds-drawer__main">
        {selectedShared && selectedStatus ? (
          <>
            <div className="embeds-drawer__shared-detail">
              <div className="embeds-drawer__shared-detail-head">
                <div className="embeds-drawer__shared-detail-info">
                  <div className="embeds-drawer__shared-title-row">
                    <h3>{selectedShared.title}</h3>
                    {selectedShared.category ? (
                      <span className="code-component-tag">
                        {selectedShared.category}
                      </span>
                    ) : null}
                    <StatusBadge tone={selectedStatus.tone}>
                      {selectedStatus.label}
                    </StatusBadge>
                  </div>
                  <div className="embeds-drawer__shared-submeta">
                    <code>::embed[{selectedShared.key}]</code>
                    <span>
                      被全站 {selectedShared.usage_count} 篇文章引用
                    </span>
                    <span>
                      {selectedShared.chrome === 'card'
                        ? '带卡片工具栏'
                        : '无边框纯嵌入'}
                    </span>
                  </div>
                  {selectedShared.description ? (
                    <p className="embeds-drawer__shared-desc">
                      {selectedShared.description}
                    </p>
                  ) : null}
                </div>

                <div className="embeds-drawer__shared-actions">
                  <button
                    className="text-button text-button--sm"
                    disabled={disabled}
                    onClick={() => onDirectReference(selectedShared)}
                    type="button"
                  >
                    <CornerDownLeft
                      size={14}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    直接引用
                  </button>
                  <button
                    className="text-button text-button--secondary text-button--sm"
                    disabled={!canCopyToPost}
                    onClick={() => onCopyToPost(selectedShared)}
                    type="button"
                  >
                    <CopyPlus size={14} strokeWidth={1.8} aria-hidden="true" />
                    复制到本文
                  </button>
                </div>
              </div>

              {selectedStatus.isOverridden ? (
                <div
                  className="embeds-drawer__override-warning"
                  role="status"
                >
                  <AlertTriangle
                    size={15}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    本文已有同名私有组件{' '}
                    <code>::embed[{selectedShared.key}]</code>
                    ，正文会优先渲染本文版本。
                  </span>
                </div>
              ) : null}
            </div>

            <div className="embeds-drawer__shared-preview">
              <div className="code-workbench__preview-bar">
                <div className="code-workbench__preview-title">
                  <span>实时效果预览</span>
                  <small>只读预览，如需修改全局版本请前往组件库管理</small>
                </div>
                <Link
                  className="text-button text-button--ghost text-button--sm"
                  onClick={onClose}
                  to="/admin/components"
                >
                  <ExternalLink
                    size={13}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  前往组件库管理
                </Link>
              </div>
              <div className="embeds-drawer__shared-preview-stage">
                {previewIsEmpty ? (
                  <p className="code-workbench__preview-empty">
                    该共享组件暂未编写可预览的代码内容。
                  </p>
                ) : (
                  <CodeEmbedFrame
                    chrome={selectedShared.chrome}
                    key={`shared-preview-${selectedShared.id}`}
                    payload={selectedShared}
                    title={selectedShared.title}
                    variant="embed"
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="embeds-drawer__empty-stage">
            <Blocks size={28} strokeWidth={1.5} aria-hidden="true" />
            <h3>共享组件库为空</h3>
            <p>
              你可以在「组件库」中集中维护跨文章复用的 HTML / CSS / JS
              交互组件，也可以将本文组件一键存入共享库。
            </p>
            <Link
              className="text-button text-button--secondary text-button--sm"
              onClick={onClose}
              to="/admin/components"
            >
              <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
              前往组件库管理
            </Link>
          </div>
        )}
      </main>
    </div>
  )
}
