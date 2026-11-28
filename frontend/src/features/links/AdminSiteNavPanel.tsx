import {
  ExternalLink,
  FolderCog,
  Navigation,
  Save,
  Search,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'

import { AdminModal } from '../../components/AdminModal.tsx'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { parseOptionalId } from '../../utils/formText.ts'
import { safePreviewHref } from '../../utils/urls.ts'
import { useAuth } from '../auth/useAuth.ts'
import { AdminSiteNavGroupsPanel } from './AdminSiteNavGroupsPanel.tsx'
import { useAdminSiteNavEditor } from './useAdminSiteNavEditor.ts'

import type {
  AdminSiteNavGroup,
  AdminSiteNavItem,
  AdminSiteNavOpenTarget,
  AdminSiteNavVisibility,
} from './types.ts'

const visibilityLabels: Record<AdminSiteNavVisibility, string> = {
  public: '公开',
  hidden: '隐藏',
  private: '后台可见',
}

export function AdminSiteNavPanel() {
  const { session } = useAuth()
  const { confirm } = useAdminFeedback()
  const [isGroupsModalOpen, setGroupsModalOpen] = useState(false)
  const editor = useAdminSiteNavEditor(session)
  const {
    deleteSiteMutation,
    filteredSites,
    groupFilterId,
    groups,
    groupsQuery,
    hasUnsavedChanges,
    isCreatingSite,
    listPageSize,
    safeListPage,
    saveSiteMutation,
    searchQuery,
    selectSite,
    selectedSite,
    setGroupFilterId,
    setListPage,
    setSearchQuery,
    siteForm,
    sites,
    sitesQuery,
    startCreatingSite,
    updateSiteForm,
    visibleSites,
  } = editor

  async function confirmDiscardIfNeeded(): Promise<boolean> {
    if (!hasUnsavedChanges) {
      return true
    }
    return confirm({
      title: '放弃未保存的导航修改？',
      description: '切换导航条目后，当前未保存的修改将会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  }

  async function handleSelectSite(site: AdminSiteNavItem) {
    if (site.id === selectedSite?.id && !isCreatingSite) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    selectSite(site)
  }

  async function handleStartCreatingSite() {
    if (isCreatingSite && !hasUnsavedChanges) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    startCreatingSite()
  }

  async function handleDeleteSite() {
    if (!selectedSite) {
      return
    }
    const ok = await confirm({
      title: `删除导航「${selectedSite.title}」？`,
      description: '删除后该导航条目将从前台导航页移除。',
      confirmLabel: '确认删除',
      cancelLabel: '取消',
      tone: 'danger',
    })
    if (ok) {
      deleteSiteMutation.mutate()
    }
  }

  return (
    <>
      <section className="admin-panel admin-panel--list">
        <div className="section-heading">
          <span>导航条目</span>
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
              onClick={() => void handleStartCreatingSite()}
              type="button"
            >
              <Navigation size={14} strokeWidth={1.8} aria-hidden="true" />
              新建导航
            </button>
          </div>
        </div>

        <label className="admin-search">
          <Search size={16} strokeWidth={1.8} aria-hidden="true" />
          <input
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="搜索标题、网址或分组"
            value={searchQuery}
          />
        </label>

        {groups.length > 0 ? (
          <div className="admin-filter-chips" role="tablist" aria-label="按分组筛选导航">
            <button
              aria-selected={groupFilterId === 'all'}
              className={
                groupFilterId === 'all' ? 'admin-chip active' : 'admin-chip'
              }
              onClick={() => setGroupFilterId('all')}
              role="tab"
              type="button"
            >
              全部
            </button>
            {groups.map((group) => (
              <button
                aria-selected={groupFilterId === group.id}
                className={
                  groupFilterId === group.id ? 'admin-chip active' : 'admin-chip'
                }
                key={group.id}
                onClick={() => setGroupFilterId(group.id)}
                role="tab"
                type="button"
              >
                {group.name}
              </button>
            ))}
          </div>
        ) : null}

        {sitesQuery.isError ? (
          <p className="form-error">导航条目加载失败</p>
        ) : null}
        <div className="content-list">
          {visibleSites.map((site) => (
            <button
              className={
                !isCreatingSite && site.id === selectedSite?.id
                  ? 'content-row active'
                  : 'content-row'
              }
              key={site.id}
              onClick={() => void handleSelectSite(site)}
              type="button"
            >
              <span>
                <strong>{site.title}</strong>
                <small>{site.description ?? site.url}</small>
                <small>{site.group_name ?? '未分组'}</small>
              </span>
              <StatusBadge tone={site.visibility}>
                {visibilityLabels[site.visibility]}
              </StatusBadge>
            </button>
          ))}
        </div>
        <ListPager
          page={safeListPage}
          pageSize={listPageSize}
          totalItems={filteredSites.length}
          isLoading={sitesQuery.isLoading}
          variant="admin"
          onPageChange={setListPage}
        />
        {!sitesQuery.isLoading && filteredSites.length === 0 ? (
          <p className="empty-state">
            {sites.length === 0
              ? '还没有导航条目。'
              : '没有符合当前筛选条件的导航条目。'}
          </p>
        ) : null}
      </section>

      <section className="admin-panel admin-panel--editor">
        <div className="section-heading section-heading--editor">
          <div className="editor-status-bar">
            <span>{isCreatingSite ? '新建导航' : '导航编辑'}</span>
            <StatusBadge tone={siteForm.visibility}>
              {visibilityLabels[siteForm.visibility]}
            </StatusBadge>
            {hasUnsavedChanges ? (
              <span className="unsaved-pill">未保存修改</span>
            ) : null}
          </div>
          <small>{groupLabel(siteForm.groupId, groups) ?? '未分组'}</small>
        </div>
        {selectedSite || isCreatingSite ? (
          <div className="admin-detail">
            <div className="admin-title-row">
              <span>
                <strong>{siteForm.title || '未命名导航'}</strong>
                <small>{siteForm.description || siteForm.url || '暂无描述'}</small>
              </span>
              <a
                className="icon-button"
                href={safePreviewHref(siteForm.url)}
                aria-label="打开导航链接"
                rel="noreferrer"
                target="_blank"
              >
                <ExternalLink size={17} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </div>
            <form
              className="content-form"
              onSubmit={(event) => {
                event.preventDefault()
                saveSiteMutation.mutate()
              }}
            >
              <label>
                标题
                <input
                  onChange={(event) => updateSiteForm('title', event.target.value)}
                  value={siteForm.title}
                />
              </label>
              <label>
                URL
                <input
                  onChange={(event) => updateSiteForm('url', event.target.value)}
                  value={siteForm.url}
                />
              </label>
              <label>
                描述
                <textarea
                  onChange={(event) =>
                    updateSiteForm('description', event.target.value)
                  }
                  rows={2}
                  value={siteForm.description}
                />
              </label>
              <div className="form-grid form-grid--two">
                <label>
                  分组
                  <select
                    onChange={(event) =>
                      updateSiteForm('groupId', parseOptionalId(event.target.value))
                    }
                    value={siteForm.groupId ?? ''}
                  >
                    <option value="">未分组</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  打开方式
                  <select
                    onChange={(event) =>
                      updateSiteForm(
                        'openTarget',
                        event.target.value as AdminSiteNavOpenTarget,
                      )
                    }
                    value={siteForm.openTarget}
                  >
                    <option value="blank">新标签打开</option>
                    <option value="self">当前页打开</option>
                  </select>
                </label>
              </div>
              <div className="form-grid form-grid--two">
                <label>
                  可见性
                  <select
                    onChange={(event) =>
                      updateSiteForm(
                        'visibility',
                        event.target.value as AdminSiteNavVisibility,
                      )
                    }
                    value={siteForm.visibility}
                  >
                    <option value="public">公开</option>
                    <option value="hidden">隐藏</option>
                    <option value="private">后台可见</option>
                  </select>
                </label>
                <label>
                  标签
                  <input
                    onChange={(event) =>
                      updateSiteForm('tagsText', event.target.value)
                    }
                    placeholder="多个标签用逗号分隔"
                    value={siteForm.tagsText}
                  />
                </label>
              </div>
              <div className="form-grid form-grid--two">
                <label>
                  图标 URL
                  <input
                    onChange={(event) => updateSiteForm('iconUrl', event.target.value)}
                    value={siteForm.iconUrl}
                  />
                </label>
                <label>
                  排序
                  <input
                    min={0}
                    onChange={(event) =>
                      updateSiteForm('sortOrder', Number(event.target.value))
                    }
                    type="number"
                    value={siteForm.sortOrder}
                  />
                </label>
              </div>
              <div className="form-actions form-actions--split">
                <button
                  className="text-button"
                  disabled={
                    !session ||
                    saveSiteMutation.isPending ||
                    siteForm.title.trim() === '' ||
                    siteForm.url.trim() === ''
                  }
                  type="submit"
                >
                  <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                  {saveSiteMutation.isPending ? '保存中' : '保存导航'}
                </button>
                {selectedSite && !isCreatingSite ? (
                  <button
                    className="text-button text-button--danger"
                    disabled={deleteSiteMutation.isPending}
                    onClick={() => void handleDeleteSite()}
                    type="button"
                  >
                    <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                    {deleteSiteMutation.isPending ? '删除中' : '删除'}
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        ) : (
          <p className="empty-state">没有选中的导航。</p>
        )}
      </section>

      <AdminModal
        className="admin-modal--detail"
        description={`共 ${groups.length} 个导航分组`}
        isOpen={isGroupsModalOpen}
        onClose={() => setGroupsModalOpen(false)}
        title="管理导航分组"
      >
        <AdminSiteNavGroupsPanel
          groups={groups}
          isLoading={groupsQuery.isLoading}
        />
      </AdminModal>
    </>
  )
}

function groupLabel(
  groupId: number | null,
  groups: AdminSiteNavGroup[],
): string | null {
  if (groupId === null) {
    return null
  }
  return groups.find((group) => group.id === groupId)?.name ?? null
}
