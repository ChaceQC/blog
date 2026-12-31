import {
  Blocks,
  Bold,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Code2,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  Heading2,
  ImagePlus,
  Link2,
  Quote,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../components/AdminModal.tsx'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { CodeEmbedFrame } from '../../components/CodeEmbedFrame.tsx'
import { ListPager } from '../../components/ListPager.tsx'
import { MathHtml } from '../../components/MathHtml.tsx'
import { StatusBadge, type StatusTone } from '../../components/StatusBadge.tsx'
import { useAuth } from '../../features/auth/useAuth.ts'
import { CodeWorkbench } from '../../features/content/CodeWorkbench.tsx'
import {
  contentStatusLabels,
  postVisibilityLabels,
} from '../../features/content/contentLabels.ts'
import {
  createEmptyCodePayload,
  extractEmbedKeys,
} from '../../features/content/embedTypes.ts'
import { PostCoverPicker } from '../../features/content/PostCoverPicker.tsx'
import { PostEmbedsDrawer } from '../../features/content/PostEmbedsDrawer.tsx'
import { PostImageInsertModal } from '../../features/content/PostImageInsertModal.tsx'
import {
  inputToLabels,
  labelsToInput,
  slugPattern,
} from '../../features/content/postForm.ts'
import {
  useAdminPostEditor,
  type PostStatusFilter,
} from '../../features/content/useAdminPostEditor.ts'

import type {
  AdminPostItem,
  ContentStatus,
  PostVisibility,
} from '../../features/content/types.ts'
import type { AdminFileItem } from '../../features/files/types.ts'

const STATUS_FILTER_OPTIONS: Array<{ label: string; value: PostStatusFilter }> = [
  { label: '全部', value: 'all' },
  { label: '草稿', value: 'draft' },
  { label: '已发布', value: 'published' },
  { label: '定时', value: 'scheduled' },
]

const postStatusTone: Record<ContentStatus, StatusTone> = {
  draft: 'draft',
  published: 'published',
  scheduled: 'scheduled',
  archived: 'archived',
}

function parseInitialStatusFilter(value: string | null): PostStatusFilter {
  if (
    value === 'draft' ||
    value === 'published' ||
    value === 'scheduled' ||
    value === 'archived'
  ) {
    return value
  }
  return 'all'
}

export function AdminPostsPage() {
  const { session } = useAuth()
  const { confirm, notify } = useAdminFeedback()
  const [searchParams, setSearchParams] = useSearchParams()
  const markdownRef = useRef<HTMLTextAreaElement>(null)
  const initialSelectionAppliedRef = useRef(false)
  const [showMetaSection, setShowMetaSection] = useState(true)
  const [showSeoSection, setShowSeoSection] = useState(false)
  const [isImageModalOpen, setImageModalOpen] = useState(false)
  const [isEmbedsDrawerOpen, setEmbedsDrawerOpen] = useState(false)
  const [isScheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [scheduleTime, setScheduleTime] = useState('')

  const editor = useAdminPostEditor(
    session,
    parseInitialStatusFilter(searchParams.get('status')),
  )
  const {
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
    isError,
    isLoading,
    isPreviewOpen,
    listPageSize,
    openPostPreview,
    posts,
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
    setSearchQuery,
    setStatusFilter,
    startNewPost,
    statusFilter,
    updateForm,
    validationError,
    visiblePosts,
  } = editor

  const isBusy = saveMutation.isPending || publishMutation.isPending
  const isPublished = selectedPost?.status === 'published'
  const slugInvalid =
    currentForm.slug.trim().length > 0 &&
    !slugPattern.test(currentForm.slug.trim())
  const hasSavedPreview = Boolean(
    selectedPost && (selectedPost.content_html || selectedPost.raw_doc?.html),
  )
  const rawDocValue = useMemo(
    () => currentForm.raw_doc ?? createEmptyCodePayload(),
    [currentForm.raw_doc],
  )
  const externalSharedRefCount = useMemo(() => {
    const localKeys = new Set(
      currentForm.embeds
        .map((item) => item.key.trim().toLowerCase())
        .filter(Boolean),
    )
    return extractEmbedKeys(currentForm.content_md).filter(
      (key) => !localKeys.has(key.toLowerCase()),
    ).length
  }, [currentForm.content_md, currentForm.embeds])
  const totalCodeComponentCount =
    currentForm.embeds.length + externalSharedRefCount

  useEffect(() => {
    if (initialSelectionAppliedRef.current || isLoading) {
      return
    }
    const targetIdParam = searchParams.get('id')
    const shouldStartNew = searchParams.get('new') === '1'
    if (targetIdParam) {
      const targetId = Number(targetIdParam)
      const matched = posts.find((post) => post.id === targetId)
      if (matched) {
        selectPost(matched)
      }
      initialSelectionAppliedRef.current = true
      return
    }
    if (shouldStartNew) {
      startNewPost()
      initialSelectionAppliedRef.current = true
      return
    }
    initialSelectionAppliedRef.current = true
  }, [isLoading, posts, searchParams, selectPost, startNewPost])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (canSave && !isBusy) {
          saveCurrent()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canSave, isBusy, saveCurrent])

  async function confirmDiscardIfNeeded(): Promise<boolean> {
    if (!hasUnsavedChanges) {
      return true
    }
    return confirm({
      title: '放弃未保存的修改？',
      description: '当前文章还有未保存的编辑内容，切换后这些改动将会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  }

  async function handleSelectPost(post: AdminPostItem) {
    if (post.id === selectedPost?.id) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    setEmbedsDrawerOpen(false)
    selectPost(post)
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('new')
      next.set('id', String(post.id))
      return next
    })
  }

  async function handleStartNewPost() {
    if (!selectedPost && !hasUnsavedChanges) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    setEmbedsDrawerOpen(false)
    startNewPost()
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('id')
      next.set('new', '1')
      return next
    })
  }

  async function handleDeletePost() {
    if (!selectedPost) {
      return
    }
    const ok = await confirm({
      title: `删除文章「${selectedPost.title}」？`,
      description: '删除后文章将从前台下线并移出列表，且关联的评论互动也会被清理。',
      confirmLabel: '确认删除',
      cancelLabel: '取消',
      tone: 'danger',
    })
    if (ok) {
      deleteMutation.mutate()
    }
  }

  function handleInsertImage(file: AdminFileItem) {
    const slug = currentForm.slug.trim()
    if (!slug) {
      notify('请先填写文章 Slug', 'warning')
      return
    }
    const altText = file.alt_text?.trim() || file.original_name
    const markdown = `![${altText}](/api/public/posts/${slug}/files/${file.id}/render)`
    insertMarkdownSnippet(markdown)
    notify(`已插入图片 ${file.original_name}`, 'success')
  }

  function handleInsertEmbedPlaceholder(
    key: string,
    options?: { fromShared?: boolean },
  ) {
    insertMarkdownSnippet(`\n::embed[${key}]\n`)
    const hasLocalSameKey = currentForm.embeds.some(
      (item) => item.key.trim().toLowerCase() === key.trim().toLowerCase(),
    )
    if (options?.fromShared && hasLocalSameKey) {
      notify(
        `已插入 ::embed[${key}]，但本文已有同名私有组件，正文会优先渲染本文版本`,
        'warning',
      )
      return
    }
    notify(`已插入组件占位符 ::embed[${key}]`, 'success')
  }

  function handleRenameEmbedKeyInMarkdown(oldKey: string, newKey: string) {
    const escaped = oldKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const nextContent = currentForm.content_md.replace(
      new RegExp(`::embed\\[${escaped}\\]`, 'g'),
      `::embed[${newKey}]`,
    )
    updateForm('content_md', nextContent)
    notify(
      `已将正文中的 ::embed[${oldKey}] 更新为 ::embed[${newKey}]`,
      'success',
    )
  }

  function openScheduleDialog() {
    setScheduleTime(currentForm.published_at ?? '')
    setScheduleModalOpen(true)
  }

  return (
    <div className="admin-flow">
      <section className="admin-heading admin-heading--with-action">
        <span>写作</span>
        <h1>文章管理</h1>
        <button
          className="text-button admin-heading__action"
          onClick={() => void handleStartNewPost()}
          type="button"
        >
          <FilePlus2 size={17} strokeWidth={1.8} aria-hidden="true" />
          新建文章
        </button>
      </section>

      <div className="admin-workspace">
        <section className="admin-panel admin-panel--list">
          <div className="section-heading">
            <span>文章列表</span>
            <small>
              {isLoading
                ? '加载中'
                : `${filteredPosts.length} / ${posts.length} 篇`}
            </small>
          </div>
          <label className="admin-search">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索标题、Slug、分类或标签"
              value={searchQuery}
            />
          </label>
          <div className="admin-filter-chips" role="tablist" aria-label="按状态筛选文章">
            {STATUS_FILTER_OPTIONS.map((option) => (
              <button
                aria-selected={statusFilter === option.value}
                className={
                  statusFilter === option.value
                    ? 'admin-chip active'
                    : 'admin-chip'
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
          {isError ? (
            <p className="form-error">文章列表加载失败</p>
          ) : (
            <div className="content-list">
              {visiblePosts.map((post) => (
                <button
                  className={
                    post.id === selectedPost?.id
                      ? 'content-row active'
                      : 'content-row'
                  }
                  key={post.id}
                  onClick={() => void handleSelectPost(post)}
                  type="button"
                >
                  <span>
                    <strong>{post.title}</strong>
                    <small>/{post.slug}</small>
                  </span>
                  <StatusBadge tone={postStatusTone[post.status]}>
                    {contentStatusLabels[post.status]}
                  </StatusBadge>
                </button>
              ))}
              {filteredPosts.length === 0 && !isLoading ? (
                <p className="empty-state">
                  {posts.length === 0
                    ? '还没有文章，先创建第一篇草稿。'
                    : '没有符合当前筛选条件的文章。'}
                </p>
              ) : null}
            </div>
          )}
          <ListPager
            page={safeListPage}
            pageSize={listPageSize}
            totalItems={filteredPosts.length}
            isLoading={isLoading}
            variant="admin"
            onPageChange={setListPage}
          />
        </section>

        <section className="admin-panel admin-panel--editor">
          <div className="section-heading section-heading--editor">
            <div className="editor-status-bar">
              <span>{selectedPost ? '编辑文章' : '新建文章'}</span>
              <StatusBadge
                tone={postStatusTone[selectedPost?.status ?? currentForm.status]}
              >
                {contentStatusLabels[selectedPost?.status ?? currentForm.status]}
              </StatusBadge>
              {hasUnsavedChanges ? (
                <span className="unsaved-pill">未保存修改</span>
              ) : selectedPost ? (
                <span className="saved-pill">已同步</span>
              ) : null}
            </div>
            <small className="editor-shortcut-hint">Ctrl / ⌘ + S 快捷保存</small>
          </div>

          <form
            className="content-form"
            onSubmit={(event) => {
              event.preventDefault()
              saveCurrent()
            }}
          >
            <div className="editor-title-block">
              <label className="editor-title-label">
                文章标题
                <input
                  className="editor-title-input"
                  onChange={(event) => updateForm('title', event.target.value)}
                  placeholder="输入文章标题…"
                  required
                  value={currentForm.title}
                />
              </label>
              <div className="editor-slug-row">
                <label className="editor-slug-field">
                  <span>/posts/</span>
                  <input
                    aria-label="Slug"
                    onChange={(event) => updateForm('slug', event.target.value)}
                    pattern="[a-z0-9][a-z0-9_\-]*"
                    placeholder="article-slug"
                    required
                    value={currentForm.slug}
                  />
                </label>
                <label className="editor-visibility-field">
                  <span>可见性</span>
                  <select
                    onChange={(event) =>
                      updateForm('visibility', event.target.value as PostVisibility)
                    }
                    value={currentForm.visibility}
                  >
                    {Object.entries(postVisibilityLabels).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {slugInvalid ? (
                <p className="form-error">
                  Slug 仅支持小写字母、数字、短横线与下划线，且须以字母或数字开头。
                </p>
              ) : null}
              {selectedPost?.status !== 'published' &&
              currentForm.status === 'scheduled' &&
              currentForm.published_at ? (
                <p className="editor-schedule-banner">
                  <CalendarClock size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    已设定定时发布：{currentForm.published_at.replace('T', ' ')}
                  </span>
                  <button
                    className="text-button text-button--ghost text-button--sm"
                    onClick={openScheduleDialog}
                    type="button"
                  >
                    调整时间
                  </button>
                </p>
              ) : null}
            </div>

            <div className="editor-mode-bar">
              <div
                aria-label="文章内容模式"
                className="admin-tabs editor-mode-tabs"
                role="tablist"
              >
                <button
                  aria-selected={currentForm.content_mode === 'markdown'}
                  className={
                    currentForm.content_mode === 'markdown'
                      ? 'admin-tab active'
                      : 'admin-tab'
                  }
                  disabled={!canWrite}
                  onClick={() => setContentMode('markdown')}
                  role="tab"
                  type="button"
                >
                  <FileText size={14} strokeWidth={1.8} aria-hidden="true" />
                  Markdown 正文
                </button>
                <button
                  aria-selected={currentForm.content_mode === 'html'}
                  className={
                    currentForm.content_mode === 'html'
                      ? 'admin-tab active'
                      : 'admin-tab'
                  }
                  disabled={!canWrite}
                  onClick={() => {
                    setEmbedsDrawerOpen(false)
                    setContentMode('html')
                  }}
                  role="tab"
                  type="button"
                >
                  <FileCode2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  原生 HTML/CSS/JS
                </button>
              </div>
              <small className="editor-mode-hint">
                {currentForm.content_mode === 'html'
                  ? '整篇将以独立沙箱文档呈现，切换模式不会丢失另一侧草稿'
                  : currentForm.embeds.length > 0 && externalSharedRefCount > 0
                    ? `已配置 ${currentForm.embeds.length} 个本文组件，正文另引用 ${externalSharedRefCount} 个共享组件`
                    : currentForm.embeds.length > 0
                      ? `已配置 ${currentForm.embeds.length} 个代码组件，可在正文中用 ::embed[标识] 引用`
                      : externalSharedRefCount > 0
                        ? `正文已引用 ${externalSharedRefCount} 个共享组件，预览与发布时将自动载入`
                        : '支持 Markdown、数学公式，也可通过代码组件插入交互模块'}
              </small>
            </div>

            {currentForm.content_mode === 'markdown' ? (
              <div className="field-group">
                <div className="markdown-toolbar">
                  <div className="markdown-tools">
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      onClick={() => wrapMarkdownSelection('## ', '', '二级标题')}
                      title="插入标题"
                      type="button"
                    >
                      <Heading2 size={15} strokeWidth={1.8} aria-hidden="true" />
                      标题
                    </button>
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      onClick={() => wrapMarkdownSelection('**', '**', '加粗文字')}
                      title="加粗"
                      type="button"
                    >
                      <Bold size={15} strokeWidth={1.8} aria-hidden="true" />
                      加粗
                    </button>
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      onClick={() => wrapMarkdownSelection('> ', '', '引用内容')}
                      title="引用"
                      type="button"
                    >
                      <Quote size={15} strokeWidth={1.8} aria-hidden="true" />
                      引用
                    </button>
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      onClick={() =>
                        wrapMarkdownSelection('```\n', '\n```', '代码内容')
                      }
                      title="代码块"
                      type="button"
                    >
                      <Code2 size={15} strokeWidth={1.8} aria-hidden="true" />
                      代码
                    </button>
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      onClick={() =>
                        wrapMarkdownSelection('[', '](https://)', '链接文字')
                      }
                      title="插入链接"
                      type="button"
                    >
                      <Link2 size={15} strokeWidth={1.8} aria-hidden="true" />
                      链接
                    </button>
                    <button
                      className="text-button text-button--secondary text-button--sm"
                      onClick={() => setImageModalOpen(true)}
                      title="从素材库插入公开图片"
                      type="button"
                    >
                      <ImagePlus
                        size={15}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      插入素材图片
                    </button>
                    <button
                      className="text-button text-button--secondary text-button--sm"
                      onClick={() => setEmbedsDrawerOpen(true)}
                      title="管理本文代码组件与共享组件库"
                      type="button"
                    >
                      <Blocks size={15} strokeWidth={1.8} aria-hidden="true" />
                      代码组件 ({totalCodeComponentCount})
                    </button>
                  </div>
                  <button
                    className="text-button text-button--secondary text-button--sm admin-preview-trigger"
                    disabled={!canPreview && !hasSavedPreview}
                    onClick={openPostPreview}
                    title="预览文章渲染效果"
                    type="button"
                  >
                    <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
                    预览
                  </button>
                </div>
                <textarea
                  aria-label="Markdown 正文"
                  className="editor-markdown-input"
                  onChange={(event) =>
                    updateForm('content_md', event.target.value)
                  }
                  placeholder="使用 Markdown 撰写正文，支持 LaTeX 数学公式、代码块与 ::embed[组件标识]…"
                  ref={markdownRef}
                  required
                  rows={16}
                  value={currentForm.content_md}
                />
              </div>
            ) : (
              <div className="field-group">
                <div className="markdown-toolbar">
                  <span className="editor-raw-toolbar-label">
                    原生文档工作台（HTML / CSS / JS / 外部 CDN）
                  </span>
                  <button
                    className="text-button text-button--secondary text-button--sm admin-preview-trigger"
                    disabled={!canPreview && !hasSavedPreview}
                    onClick={openPostPreview}
                    title="预览文章渲染效果"
                    type="button"
                  >
                    <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
                    文章预览
                  </button>
                </div>
                <CodeWorkbench
                  disabled={!canWrite}
                  key={selectedPost ? `post-${selectedPost.id}` : 'post-new'}
                  mode="document"
                  onChange={(nextDoc) => updateForm('raw_doc', nextDoc)}
                  value={rawDocValue}
                />
              </div>
            )}

            <div className="editor-collapsible">
              <button
                aria-expanded={showMetaSection}
                className="editor-collapsible__toggle"
                onClick={() => setShowMetaSection((current) => !current)}
                type="button"
              >
                <span>文章属性（分类、标签、封面与摘要）</span>
                {showMetaSection ? (
                  <ChevronUp size={16} strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
              {showMetaSection ? (
                <div className="editor-collapsible__body">
                  <div className="form-grid form-grid--two">
                    <label>
                      分类
                      <input
                        placeholder="随笔，技术"
                        value={labelsToInput(currentForm.category_names)}
                        onChange={(event) =>
                          updateForm(
                            'category_names',
                            inputToLabels(event.target.value),
                          )
                        }
                      />
                    </label>
                    <label>
                      标签
                      <input
                        placeholder="React，FastAPI，生活"
                        value={labelsToInput(currentForm.tag_names)}
                        onChange={(event) =>
                          updateForm(
                            'tag_names',
                            inputToLabels(event.target.value),
                          )
                        }
                      />
                    </label>
                  </div>
                  <PostCoverPicker
                    disabled={!canWrite}
                    value={currentForm.cover_file_id}
                    onChange={(value) => updateForm('cover_file_id', value)}
                  />
                  <label>
                    摘要
                    <textarea
                      placeholder="简短概述文章主题，将展示在文章列表中"
                      value={currentForm.summary ?? ''}
                      onChange={(event) =>
                        updateForm('summary', event.target.value)
                      }
                      rows={3}
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <div className="editor-collapsible">
              <button
                aria-expanded={showSeoSection}
                className="editor-collapsible__toggle"
                onClick={() => setShowSeoSection((current) => !current)}
                type="button"
              >
                <span>SEO 与搜索引擎元数据（可选）</span>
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
                        placeholder="留空时默认使用文章标题"
                        value={currentForm.seo_title ?? ''}
                        onChange={(event) =>
                          updateForm('seo_title', event.target.value)
                        }
                      />
                    </label>
                    <label>
                      SEO 关键词
                      <input
                        value={currentForm.seo_keywords ?? ''}
                        onChange={(event) =>
                          updateForm('seo_keywords', event.target.value)
                        }
                        placeholder="多个关键词用逗号分隔"
                      />
                    </label>
                  </div>
                  <label>
                    SEO 描述
                    <textarea
                      placeholder="留空时默认使用文章摘要"
                      value={currentForm.seo_description ?? ''}
                      onChange={(event) =>
                        updateForm('seo_description', event.target.value)
                      }
                      rows={2}
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <div className="form-actions form-actions--split">
              <div className="form-actions__group">
                {isPublished ? (
                  <>
                    <button
                      className="text-button"
                      disabled={!canSave || isBusy}
                      title={!isBasicValid ? (validationError ?? undefined) : undefined}
                      type="submit"
                    >
                      <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                      {saveMutation.isPending ? '保存中' : '保存更新'}
                    </button>
                    <button
                      className="text-button text-button--secondary"
                      disabled={!canSaveDraft || isBusy}
                      onClick={saveAsDraft}
                      type="button"
                    >
                      <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
                      退回草稿
                    </button>
                  </>
                ) : (
                  <>
                    {canPublish ? (
                      <button
                        className="text-button"
                        disabled={!canPublishNow || isBusy}
                        onClick={publishNow}
                        title={
                          !isBasicValid
                            ? (validationError ?? undefined)
                            : '保存当前内容并立即发布'
                        }
                        type="button"
                      >
                        <Rocket size={16} strokeWidth={1.8} aria-hidden="true" />
                        {publishMutation.isPending ? '发布中' : '发布文章'}
                      </button>
                    ) : null}
                    <button
                      className={
                        canPublish
                          ? 'text-button text-button--secondary'
                          : 'text-button'
                      }
                      disabled={!canSave || isBusy}
                      title={!isBasicValid ? (validationError ?? undefined) : undefined}
                      type="submit"
                    >
                      <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                      {saveMutation.isPending ? '保存中' : '保存草稿'}
                    </button>
                    <button
                      className="text-button text-button--ghost"
                      disabled={!canSaveDraft || isBusy}
                      onClick={openScheduleDialog}
                      type="button"
                    >
                      <CalendarClock size={16} strokeWidth={1.8} aria-hidden="true" />
                      定时发布
                    </button>
                  </>
                )}
              </div>

              {selectedPost ? (
                <button
                  className="text-button text-button--danger"
                  disabled={!canWrite || deleteMutation.isPending}
                  onClick={() => void handleDeletePost()}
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
        description={previewQuery.isFetching ? '正在更新预览…' : '当前渲染结果'}
        isOpen={isPreviewOpen}
        onClose={() => setPreviewOpen(false)}
        title="文章预览"
      >
        {previewResult?.content_mode === 'html' && previewResult.raw_doc ? (
          <CodeEmbedFrame
            chrome="bare"
            payload={previewResult.raw_doc}
            title={currentForm.title.trim() || '原生页面预览'}
            variant="document"
          />
        ) : previewResult?.content_html ? (
          <MathHtml
            className="content-preview content-preview--modal"
            embeds={previewResult.embeds}
            html={previewResult.content_html}
          />
        ) : (
          <p className="empty-state">
            {currentForm.content_mode === 'html'
              ? '填写 Slug 和 HTML 代码后显示预览。'
              : '填写 Slug 和正文后显示预览。'}
          </p>
        )}
        {previewQuery.isError ? (
          <p className="form-error">预览暂时无法更新</p>
        ) : null}
      </AdminModal>

      <PostEmbedsDrawer
        canWrite={canWrite}
        contentMd={currentForm.content_md}
        disabled={!canWrite}
        embeds={currentForm.embeds}
        isOpen={isEmbedsDrawerOpen}
        onChangeEmbeds={(nextEmbeds) => updateForm('embeds', nextEmbeds)}
        onClose={() => setEmbedsDrawerOpen(false)}
        onInsertPlaceholder={handleInsertEmbedPlaceholder}
        onRenameKeyInMarkdown={handleRenameEmbedKeyInMarkdown}
      />

      <PostImageInsertModal
        isOpen={isImageModalOpen}
        onClose={() => setImageModalOpen(false)}
        onSelect={handleInsertImage}
        slug={currentForm.slug}
      />

      <AdminModal
        className="admin-modal--confirm"
        description="到达设定时间后，文章将自动切换为公开可见。"
        isOpen={isScheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="设定定时发布"
      >
        <div className="content-form">
          <label>
            发布时间（北京时间）
            <input
              onChange={(event) => setScheduleTime(event.target.value)}
              type="datetime-local"
              value={scheduleTime}
            />
          </label>
          <div className="admin-confirm__actions">
            <button
              className="text-button text-button--secondary"
              onClick={() => setScheduleModalOpen(false)}
              type="button"
            >
              取消
            </button>
            <button
              className="text-button"
              disabled={!scheduleTime.trim() || isBusy}
              onClick={() => {
                schedulePost(scheduleTime)
                setScheduleModalOpen(false)
              }}
              type="button"
            >
              确认定时
            </button>
          </div>
        </div>
      </AdminModal>
    </div>
  )

  function wrapMarkdownSelection(
    prefix: string,
    suffix: string,
    fallback: string,
  ) {
    const textarea = markdownRef.current
    const start = textarea?.selectionStart ?? currentForm.content_md.length
    const end = textarea?.selectionEnd ?? currentForm.content_md.length
    const selectedText = currentForm.content_md.slice(start, end) || fallback
    const snippet = `${prefix}${selectedText}${suffix}`
    const nextContent = `${currentForm.content_md.slice(0, start)}${snippet}${currentForm.content_md.slice(end)}`
    updateForm('content_md', nextContent)
    window.requestAnimationFrame(() => {
      markdownRef.current?.focus()
      const cursor = start + snippet.length
      markdownRef.current?.setSelectionRange(cursor, cursor)
    })
  }

  function insertMarkdownSnippet(snippet: string) {
    const textarea = markdownRef.current
    const start = textarea?.selectionStart ?? currentForm.content_md.length
    const end = textarea?.selectionEnd ?? currentForm.content_md.length
    const nextContent = `${currentForm.content_md.slice(0, start)}${snippet}${currentForm.content_md.slice(end)}`
    updateForm('content_md', nextContent)
    window.requestAnimationFrame(() => {
      markdownRef.current?.focus()
      const cursor = start + snippet.length
      markdownRef.current?.setSelectionRange(cursor, cursor)
    })
  }
}
