import { Plus, Save, Search, Trash2 } from 'lucide-react'
import { useEffect } from 'react'

import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useAuth } from '../../features/auth/useAuth.ts'
import { CodeComponentMetaForm } from '../../features/content/CodeComponentMetaForm.tsx'
import { CodeWorkbench } from '../../features/content/CodeWorkbench.tsx'
import { useAdminCodeComponents } from '../../features/content/useAdminCodeComponents.ts'

import type { AdminCodeComponentItem } from '../../features/content/types.ts'

export function AdminCodeComponentsPage() {
  const { session } = useAuth()
  const { confirm } = useAdminFeedback()
  const editor = useAdminCodeComponents(session)
  const {
    canSave,
    canWrite,
    categories,
    categoryFilter,
    components,
    currentForm,
    deleteMutation,
    filteredComponents,
    hasUnsavedChanges,
    isBasicValid,
    isError,
    isKeyDuplicate,
    isKeyPatternValid,
    isLoading,
    isTitleMissing,
    listPageSize,
    safeListPage,
    saveCurrent,
    saveMutation,
    searchQuery,
    selectComponent,
    selectedComponent,
    setCategoryFilter,
    setListPage,
    setSearchQuery,
    startNewComponent,
    updateCodePayload,
    updateForm,
    validationError,
    visibleComponents,
    workbenchEpoch,
  } = editor

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (canSave && !saveMutation.isPending) {
          saveCurrent()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canSave, saveCurrent, saveMutation.isPending])

  async function confirmDiscardIfNeeded(): Promise<boolean> {
    if (!hasUnsavedChanges) {
      return true
    }
    return confirm({
      title: '放弃未保存的组件修改？',
      description: '当前共享组件还有未保存的编辑内容，切换后这些改动将会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  }

  async function handleSelectComponent(item: AdminCodeComponentItem) {
    if (item.id === selectedComponent?.id) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    selectComponent(item)
  }

  async function handleStartNew() {
    if (!selectedComponent && !hasUnsavedChanges) {
      return
    }
    if (!(await confirmDiscardIfNeeded())) {
      return
    }
    startNewComponent()
  }

  async function handleDelete() {
    if (!selectedComponent) {
      return
    }
    const description =
      selectedComponent.usage_count > 0
        ? `当前仍有 ${selectedComponent.usage_count} 篇文章直接引用该组件，删除后这些位置将显示未找到组件。`
        : '删除后该组件将从共享组件库中永久移除，无法撤销。'
    const ok = await confirm({
      title: `删除共享组件「${selectedComponent.title}」？`,
      description,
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
        <span>写作</span>
        <h1>组件库</h1>
        <button
          className="text-button admin-heading__action"
          disabled={!canWrite}
          onClick={() => void handleStartNew()}
          type="button"
        >
          <Plus size={17} strokeWidth={1.8} aria-hidden="true" />
          新建组件
        </button>
      </section>

      <div className="admin-workspace">
        <section className="admin-panel admin-panel--list">
          <div className="section-heading">
            <span>共享组件</span>
            <small>
              {isLoading
                ? '加载中'
                : `${filteredComponents.length} / ${components.length} 个`}
            </small>
          </div>

          <label className="admin-search">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索标题、标识、分类或简介"
              value={searchQuery}
            />
          </label>

          <div
            aria-label="按分类筛选共享组件"
            className="admin-filter-chips"
            role="tablist"
          >
            <button
              aria-selected={categoryFilter === 'all'}
              className={
                categoryFilter === 'all' ? 'admin-chip active' : 'admin-chip'
              }
              onClick={() => setCategoryFilter('all')}
              role="tab"
              type="button"
            >
              全部
            </button>
            {categories.map((category) => (
              <button
                aria-selected={categoryFilter === category}
                className={
                  categoryFilter === category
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

          {isError ? (
            <p className="form-error">共享组件列表加载失败</p>
          ) : (
            <div className="content-list">
              {visibleComponents.map((item) => (
                <button
                  className={
                    item.id === selectedComponent?.id
                      ? 'content-row code-component-row active'
                      : 'content-row code-component-row'
                  }
                  key={item.id}
                  onClick={() => void handleSelectComponent(item)}
                  type="button"
                >
                  <span>
                    <span className="code-component-row__title">
                      <strong>{item.title}</strong>
                      {item.category ? (
                        <span className="code-component-tag">
                          {item.category}
                        </span>
                      ) : null}
                    </span>
                    <code>::embed[{item.key}]</code>
                  </span>
                  <StatusBadge
                    tone={item.usage_count > 0 ? 'info' : 'neutral'}
                  >
                    {`被 ${item.usage_count} 篇引用`}
                  </StatusBadge>
                </button>
              ))}
              {filteredComponents.length === 0 && !isLoading ? (
                <p className="empty-state">
                  {components.length === 0
                    ? '还没有共享代码组件，点击右上角创建第一个可复用组件。'
                    : '没有符合当前筛选条件的共享组件。'}
                </p>
              ) : null}
            </div>
          )}

          <ListPager
            isLoading={isLoading}
            onPageChange={setListPage}
            page={safeListPage}
            pageSize={listPageSize}
            totalItems={filteredComponents.length}
            variant="admin"
          />
        </section>

        <section className="admin-panel admin-panel--editor">
          <div className="section-heading section-heading--editor">
            <div className="editor-status-bar">
              <span>{selectedComponent ? '编辑组件' : '新建组件'}</span>
              {selectedComponent ? (
                <StatusBadge
                  tone={selectedComponent.usage_count > 0 ? 'info' : 'neutral'}
                >
                  {`被 ${selectedComponent.usage_count} 篇引用`}
                </StatusBadge>
              ) : null}
              {hasUnsavedChanges ? (
                <span className="unsaved-pill">未保存修改</span>
              ) : selectedComponent ? (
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
            <CodeComponentMetaForm
              categories={categories}
              disabled={!canWrite}
              form={currentForm}
              isKeyDuplicate={isKeyDuplicate}
              isKeyPatternValid={isKeyPatternValid}
              isTitleMissing={isTitleMissing}
              onUpdateField={updateForm}
            />

            <CodeWorkbench
              disabled={!canWrite}
              key={workbenchEpoch}
              mode="embed"
              onChange={updateCodePayload}
              value={currentForm}
            />

            <div className="form-actions form-actions--split">
              <div className="form-actions__group">
                <button
                  className="text-button"
                  disabled={!canSave || saveMutation.isPending}
                  title={!isBasicValid ? (validationError ?? undefined) : undefined}
                  type="submit"
                >
                  <Save size={16} strokeWidth={1.8} aria-hidden="true" />
                  {saveMutation.isPending
                    ? '保存中'
                    : selectedComponent
                      ? '保存更新'
                      : '保存组件'}
                </button>
                {!isBasicValid && validationError ? (
                  <small className="code-component-meta__validation">
                    {validationError}
                  </small>
                ) : null}
              </div>

              {selectedComponent ? (
                <button
                  className="text-button text-button--danger"
                  disabled={!canWrite || deleteMutation.isPending}
                  onClick={() => void handleDelete()}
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
    </div>
  )
}
