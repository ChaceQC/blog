import {
  CheckCircle2,
  ExternalLink,
  FolderCog,
  Link2,
  Save,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'

import { AdminModal } from '../../components/AdminModal.tsx'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { safePreviewHref } from '../../utils/urls.ts'
import { useAuth } from '../auth/useAuth.ts'
import { AdminFriendLinkGroupsPanel } from './AdminFriendLinkGroupsPanel.tsx'
import {
  formatDateTime,
  formatFriendLinkCheck,
  groupLabel,
  linkStatusLabels,
  parseOptionalId,
} from './friendLinkForm.ts'
import {
  useAdminFriendLinksEditor,
  type FriendLinkStatusFilter,
  type ReviewedFriendLinkStatus,
} from './useAdminFriendLinksEditor.ts'

import type { AdminFriendLink } from './types.ts'

const LINK_STATUS_FILTERS: Array<{
  label: string
  value: FriendLinkStatusFilter
}> = [
  { label: '全部', value: 'all' },
  { label: '待审核', value: 'pending' },
  { label: '已通过', value: 'healthy' },
  { label: '已拒绝', value: 'rejected' },
]

export function AdminFriendLinksPanel() {
  const { session } = useAuth()
  const { confirm } = useAdminFeedback()
  const [isGroupsModalOpen, setGroupsModalOpen] = useState(false)
  const editor = useAdminFriendLinksEditor(session)
  const {
    canSaveForm,
    deleteMutation,
    filteredLinks,
    form,
    groups,
    groupsQuery,
    hasUnsavedChanges,
    isCreating,
    isPendingReview,
    isReviewedLink,
    links,
    linksQuery,
    listPageSize,
    reviewAndSaveMutation,
    safeListPage,
    saveMutation,
    searchQuery,
    selectLink,
    selectedLink,
    setListPage,
    setSearchQuery,
    setStatusFilter,
    startCreating,
    statusFilter,
    updateForm,
    visibleLinks,
  } = editor

  async function confirmDiscardIfNeeded(): Promise<boolean> {
    if (!hasUnsavedChanges) {
      return true
    }
    return confirm({
      title: '放弃未保存的友链修改？',
      description: '切换友链后，当前未保存的修改将会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  }

  async function handleSelectLink(link: AdminFriendLink) {
    if (link.id === selectedLink?.id && !isCreating) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    selectLink(link)
  }

  async function handleStartCreating() {
    if (isCreating && !hasUnsavedChanges) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    startCreating()
  }

  async function handleDeleteLink() {
    if (!selectedLink) {
      return
    }
    const ok = await confirm({
      title: `删除友链「${selectedLink.name}」？`,
      description: '删除后该友链会立即从前台友链页移除。',
      confirmLabel: '确认删除',
      cancelLabel: '取消',
      tone: 'danger',
    })
    if (ok) {
      deleteMutation.mutate()
    }
  }

  return (
    <>
      <section className="admin-panel admin-panel--list">
        <div className="section-heading">
          <span>友链列表</span>
          <div className="section-heading__actions">
            <button
              className="text-button text-button--ghost text-button--sm"
              onClick={() => setGroupsModalOpen(true)}
              type="button"
            >
              <FolderCog size={14} strokeWidth={1.8} aria-hidden="true" />
              分组 ({groups.length})
            </button>
            <button
              className="text-button text-button--secondary text-button--sm"
              onClick={() => void handleStartCreating()}
              type="button"
            >
              <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
              新建友链
            </button>
          </div>
        </div>

        <label className="admin-search">
          <Search size={16} strokeWidth={1.8} aria-hidden="true" />
          <input
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="搜索名称、网址或描述"
            value={searchQuery}
          />
        </label>

        <div className="admin-filter-chips" role="tablist" aria-label="筛选友链状态">
          {LINK_STATUS_FILTERS.map((option) => (
            <button
              aria-selected={statusFilter === option.value}
              className={
                statusFilter === option.value ? 'admin-chip active' : 'admin-chip'
              }
              key={option.value}
              onClick={() => setStatusFilter(option.value)}
              role="tab"
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>

        {linksQuery.isError ? <p className="form-error">友链列表加载失败</p> : null}
        <div className="content-list">
          {visibleLinks.map((link) => (
            <button
              className={
                !isCreating && link.id === selectedLink?.id
                  ? 'content-row active'
                  : 'content-row'
              }
              key={link.id}
              onClick={() => void handleSelectLink(link)}
              type="button"
            >
              <span>
                <strong>{link.name}</strong>
                <small>{link.url}</small>
                <small>{formatFriendLinkCheck(link)}</small>
              </span>
              <StatusBadge tone={link.status}>
                {linkStatusLabels[link.status]}
              </StatusBadge>
            </button>
          ))}
        </div>
        <ListPager
          page={safeListPage}
          pageSize={listPageSize}
          totalItems={filteredLinks.length}
          isLoading={linksQuery.isLoading}
          variant="admin"
          onPageChange={setListPage}
        />
        {!linksQuery.isLoading && filteredLinks.length === 0 ? (
          <p className="empty-state">
            {links.length === 0
              ? '还没有待管理的友链。'
              : '没有符合当前筛选条件的友链。'}
          </p>
        ) : null}
      </section>

      <section className="admin-panel admin-panel--editor">
        <div className="section-heading section-heading--editor">
          <div className="editor-status-bar">
            <span>{isCreating ? '新建友链' : '友链编辑'}</span>
            {selectedLink && !isCreating ? (
              <StatusBadge tone={selectedLink.status}>
                {linkStatusLabels[selectedLink.status]}
              </StatusBadge>
            ) : null}
            {hasUnsavedChanges ? (
              <span className="unsaved-pill">未保存修改</span>
            ) : null}
          </div>
          <small>{groupLabel(form.groupId, groups) ?? '未分组'}</small>
        </div>
        {selectedLink || isCreating ? (
          <div className="admin-detail">
            <div className="admin-title-row">
              <span>
                <strong>{form.name || '未命名友链'}</strong>
                <small>{form.description || '暂无描述'}</small>
              </span>
              <a
                className="icon-button"
                href={safePreviewHref(form.url)}
                aria-label="打开友链"
                rel="noreferrer"
                target="_blank"
              >
                <ExternalLink size={17} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </div>
            <form className="content-form">
              <div
                className={
                  isReviewedLink
                    ? 'form-grid form-grid--three'
                    : 'form-grid form-grid--two'
                }
              >
                <label>
                  名称
                  <input
                    onChange={(event) => updateForm('name', event.target.value)}
                    value={form.name}
                  />
                </label>
                {isReviewedLink ? (
                  <label>
                    状态
                    <select
                      onChange={(event) =>
                        updateForm(
                          'status',
                          event.target.value as ReviewedFriendLinkStatus,
                        )
                      }
                      value={form.status}
                    >
                      <option value="healthy">通过</option>
                      <option value="rejected">已拒绝</option>
                    </select>
                  </label>
                ) : null}
                <label>
                  分组
                  <select
                    onChange={(event) =>
                      updateForm('groupId', parseOptionalId(event.target.value))
                    }
                    value={form.groupId ?? ''}
                  >
                    <option value="">未分组</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                站点 URL
                <input
                  onChange={(event) => updateForm('url', event.target.value)}
                  value={form.url}
                />
              </label>
              <label>
                描述
                <textarea
                  onChange={(event) => updateForm('description', event.target.value)}
                  rows={3}
                  value={form.description}
                />
              </label>
              <div className="form-grid form-grid--two">
                <label>
                  头像 URL
                  <input
                    onChange={(event) => updateForm('avatarUrl', event.target.value)}
                    value={form.avatarUrl}
                  />
                </label>
                <label>
                  RSS URL
                  <input
                    onChange={(event) => updateForm('rssUrl', event.target.value)}
                    value={form.rssUrl}
                  />
                </label>
              </div>
              <label>
                排序
                <input
                  min={0}
                  onChange={(event) =>
                    updateForm('sortOrder', Number(event.target.value))
                  }
                  type="number"
                  value={form.sortOrder}
                />
              </label>
            </form>
            {selectedLink && !isCreating ? (
              <dl className="detail-list">
                <div>
                  <dt>状态检查</dt>
                  <dd>{formatFriendLinkCheck(selectedLink)}</dd>
                </div>
                <div>
                  <dt>最近检查</dt>
                  <dd>{formatDateTime(selectedLink.last_checked_at)}</dd>
                </div>
              </dl>
            ) : null}
            <div className="form-actions form-actions--split">
              <div className="form-actions__group">
                {isPendingReview ? (
                  <>
                    <button
                      className="text-button"
                      disabled={!canSaveForm || reviewAndSaveMutation.isPending}
                      onClick={() => reviewAndSaveMutation.mutate('healthy')}
                      type="button"
                    >
                      <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />
                      {reviewAndSaveMutation.isPending ? '保存中' : '审核通过'}
                    </button>
                    <button
                      className="text-button text-button--secondary"
                      disabled={!canSaveForm || reviewAndSaveMutation.isPending}
                      onClick={() => reviewAndSaveMutation.mutate('rejected')}
                      type="button"
                    >
                      <XCircle size={16} strokeWidth={1.8} aria-hidden="true" />
                      拒绝申请
                    </button>
                  </>
                ) : (
                  <button
                    className="text-button"
                    disabled={
                      !canSaveForm ||
                      (!isCreating && !hasUnsavedChanges) ||
                      saveMutation.isPending
                    }
                    onClick={() => saveMutation.mutate()}
                    type="button"
                  >
                    <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                    {saveMutation.isPending ? '保存中' : '保存友链'}
                  </button>
                )}
              </div>

              {selectedLink && !isCreating ? (
                <button
                  className="text-button text-button--danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => void handleDeleteLink()}
                  type="button"
                >
                  <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                  {deleteMutation.isPending ? '删除中' : '删除'}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="empty-state">没有选中的友链。</p>
        )}
      </section>

      <AdminModal
        className="admin-modal--detail"
        description={`共 ${groups.length} 个友链分组`}
        isOpen={isGroupsModalOpen}
        onClose={() => setGroupsModalOpen(false)}
        title="管理友链分组"
      >
        <AdminFriendLinkGroupsPanel
          groups={groups}
          isLoading={groupsQuery.isLoading}
        />
      </AdminModal>
    </>
  )
}
