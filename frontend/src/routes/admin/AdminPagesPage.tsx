import {
  ChevronDown,
  ChevronUp,
  Eye,
  FilePlus2,
  Save,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { AdminModal } from '../../components/AdminModal.tsx'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { MathHtml } from '../../components/MathHtml.tsx'
import { StatusBadge, type StatusTone } from '../../components/StatusBadge.tsx'
import { useAuth } from '../../features/auth/useAuth.ts'
import { contentStatusLabels } from '../../features/content/contentLabels.ts'
import { useAdminPageEditor } from '../../features/content/useAdminPageEditor.ts'

import type {
  AdminPageItem,
  ContentStatus,
} from '../../features/content/types.ts'

const pageStatusTone: Record<ContentStatus, StatusTone> = {
  draft: 'draft',
  published: 'published',
  scheduled: 'scheduled',
  archived: 'archived',
}

export function AdminPagesPage() {
  const { session } = useAuth()
  const { confirm } = useAdminFeedback()
  const [showSeoSection, setShowSeoSection] = useState(false)
  const editor = useAdminPageEditor(session)
  const {
    deleteMutation,
    filteredPages,
    form,
    hasUnsavedChanges,
    isError,
    isLoading,
    isPreviewOpen,
    listPageSize,
    pages,
    safeListPage,
    saveMutation,
    searchQuery,
    selectedPage,
    selectPage,
    setListPage,
    setPreviewOpen,
    setSearchQuery,
    startNewPage,
    updateForm,
    visiblePages,
  } = editor

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (!saveMutation.isPending && form.title.trim() && form.slug.trim()) {
          saveMutation.mutate()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [form.slug, form.title, saveMutation])

  async function confirmDiscardIfNeeded(): Promise<boolean> {
    if (!hasUnsavedChanges) {
      return true
    }
    return confirm({
      title: '放弃未保存的页面修改？',
      description: '切换页面后，当前未保存的编辑内容将会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  }

  async function handleSelectPage(page: AdminPageItem) {
    if (page.id === selectedPage?.id) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    selectPage(page)
  }

  async function handleStartNewPage() {
    if (!selectedPage && !hasUnsavedChanges) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    startNewPage()
  }

  async function handleDeletePage() {
    if (!selectedPage) {
      return
    }
    const ok = await confirm({
      title: `删除独立页面「${selectedPage.title}」？`,
      description: '删除后该页面地址将无法再访问。',
      confirmLabel: '确认删除',
      cancelLabel: '取消',
      tone: 'danger',
    })
    if (ok) {
      deleteMutation.mutate()
    }
  }

  return (
    <div className="admin-flow">
      <section className="admin-heading admin-heading--with-action">
        <span>页面</span>
        <h1>页面管理</h1>
        <button
          className="text-button admin-heading__action"
          onClick={() => void handleStartNewPage()}
          type="button"
        >
          <FilePlus2 size={17} strokeWidth={1.8} aria-hidden="true" />
          新建页面
        </button>
      </section>

      <div className="admin-workspace">
        <section className="admin-panel admin-panel--list">
          <div className="section-heading">
            <span>页面列表</span>
            <small>
              {isLoading
                ? '加载中'
                : `${filteredPages.length} / ${pages.length} 页`}
            </small>
          </div>
          <label className="admin-search">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索页面标题或 Slug"
              value={searchQuery}
            />
          </label>
          {isError ? (
            <p className="form-error">页面列表加载失败</p>
          ) : (
            <div className="content-list">
              {visiblePages.map((page) => (
                <button
                  className={
                    page.id === selectedPage?.id
                      ? 'content-row active'
                      : 'content-row'
                  }
                  key={page.id}
                  onClick={() => void handleSelectPage(page)}
                  type="button"
                >
                  <span>
                    <strong>{page.title}</strong>
                    <small>
                      /{page.slug}
                      {page.show_in_nav ? ' · 导航显示' : ''}
                    </small>
                  </span>
                  <StatusBadge tone={pageStatusTone[page.status]}>
                    {contentStatusLabels[page.status]}
                  </StatusBadge>
                </button>
              ))}
              {filteredPages.length === 0 && !isLoading ? (
                <p className="empty-state">
                  {pages.length === 0
                    ? '还没有独立页面。'
                    : '没有匹配的独立页面。'}
                </p>
              ) : null}
            </div>
          )}
          <ListPager
            page={safeListPage}
            pageSize={listPageSize}
            totalItems={filteredPages.length}
            isLoading={isLoading}
            variant="admin"
            onPageChange={setListPage}
          />
        </section>

        <section className="admin-panel admin-panel--editor">
          <div className="section-heading section-heading--editor">
            <div className="editor-status-bar">
              <span>{selectedPage ? '编辑页面' : '新建页面'}</span>
              <StatusBadge tone={pageStatusTone[form.status]}>
                {contentStatusLabels[form.status]}
              </StatusBadge>
              {hasUnsavedChanges ? (
                <span className="unsaved-pill">未保存修改</span>
              ) : selectedPage ? (
                <span className="saved-pill">已同步</span>
              ) : null}
            </div>
            <small className="editor-shortcut-hint">保存后会更新预览</small>
          </div>
          <form
            className="content-form"
            onSubmit={(event) => {
              event.preventDefault()
              saveMutation.mutate()
            }}
          >
            <div className="form-grid form-grid--two">
              <label>
                标题
                <input
                  value={form.title}
                  onChange={(event) => updateForm('title', event.target.value)}
                  required
                />
              </label>
              <label>
                Slug
                <input
                  value={form.slug}
                  onChange={(event) => updateForm('slug', event.target.value)}
                  pattern="[a-z0-9][a-z0-9_\-]*"
                  required
                />
              </label>
            </div>
            <div className="form-grid form-grid--three">
              <label>
                状态
                <select
                  value={form.status}
                  onChange={(event) =>
                    updateForm('status', event.target.value as ContentStatus)
                  }
                >
                  {Object.entries(contentStatusLabels).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                排序
                <input
                  min={0}
                  max={10000}
                  type="number"
                  value={form.sort_order}
                  onChange={(event) =>
                    updateForm('sort_order', Number(event.target.value))
                  }
                />
              </label>
              <label className="checkbox-field">
                <input
                  checked={form.show_in_nav}
                  onChange={(event) =>
                    updateForm('show_in_nav', event.target.checked)
                  }
                  type="checkbox"
                />
                显示在导航
              </label>
            </div>
            <div className="field-group">
              <div className="markdown-toolbar">
                <span className="field-label">Markdown 正文</span>
                <button
                  className="text-button text-button--secondary text-button--sm admin-preview-trigger"
                  disabled={!selectedPage?.content_html}
                  onClick={() => setPreviewOpen(true)}
                  title={
                    selectedPage?.content_html
                      ? '预览保存后的渲染结果'
                      : '保存页面后可查看预览'
                  }
                  type="button"
                >
                  <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
                  预览
                </button>
              </div>
              <textarea
                aria-label="Markdown 正文"
                className="editor-markdown-input"
                value={form.content_md}
                onChange={(event) => updateForm('content_md', event.target.value)}
                rows={15}
                required
              />
            </div>

            <div className="editor-collapsible">
              <button
                aria-expanded={showSeoSection}
                className="editor-collapsible__toggle"
                onClick={() => setShowSeoSection((current) => !current)}
                type="button"
              >
                <span>SEO 元数据（可选）</span>
                {showSeoSection ? (
                  <ChevronUp size={16} strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
              {showSeoSection ? (
                <div className="editor-collapsible__body">
                  <div className="form-grid form-grid--two">
                    <label>
                      SEO 标题
                      <input
                        value={form.seo_title ?? ''}
                        onChange={(event) =>
                          updateForm('seo_title', event.target.value)
                        }
                      />
                    </label>
                    <label>
                      SEO 描述
                      <textarea
                        value={form.seo_description ?? ''}
                        onChange={(event) =>
                          updateForm('seo_description', event.target.value)
                        }
                        rows={2}
                      />
                    </label>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="form-actions form-actions--split">
              <button
                className="text-button"
                disabled={saveMutation.isPending}
                type="submit"
              >
                <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                {saveMutation.isPending ? '保存中' : '保存页面'}
              </button>
              {selectedPage ? (
                <button
                  className="text-button text-button--danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => void handleDeletePage()}
                  type="button"
                >
                  <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                  {deleteMutation.isPending ? '删除中' : '删除'}
                </button>
              ) : null}
            </div>
          </form>
        </section>
      </div>
      <AdminModal
        className="admin-modal--wide"
        description="保存后的渲染结果"
        isOpen={isPreviewOpen}
        onClose={() => setPreviewOpen(false)}
        title="页面预览"
      >
        {selectedPage ? (
          <MathHtml
            className="content-preview content-preview--modal"
            html={selectedPage.content_html}
          />
        ) : (
          <p className="empty-state">保存后可查看后端渲染结果。</p>
        )}
      </AdminModal>
    </div>
  )
}
