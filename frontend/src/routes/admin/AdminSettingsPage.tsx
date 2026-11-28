import { Plus, Save, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useEffect } from 'react'

import { CachedAvatarImage } from '../../features/settings/CachedAvatarImage.tsx'
import {
  settingSectionLabels,
  useAdminSiteProfileEditor,
} from '../../features/settings/useAdminSiteProfileEditor.ts'
import { useAuth } from '../../features/auth/useAuth.ts'

import type { SettingSection } from '../../features/settings/useAdminSiteProfileEditor.ts'

export function AdminSettingsPage() {
  const { session } = useAuth()
  const editor = useAdminSiteProfileEditor(session)
  const {
    activeSection,
    addSocialLink,
    form,
    hasUnsavedChanges,
    isError,
    isLoading,
    removeSocialLink,
    saveMutation,
    setActiveSection,
    updateForm,
    updateMusing,
    updateSocialLink,
  } = editor

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (session && hasUnsavedChanges && !saveMutation.isPending) {
          saveMutation.mutate()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasUnsavedChanges, saveMutation, session])

  return (
    <div className="admin-flow">
      <section className="admin-heading admin-heading--with-action">
        <span>偏好</span>
        <h1>站点资料</h1>
        <button
          className="text-button admin-heading__action"
          disabled={!session || !hasUnsavedChanges || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
          title={!hasUnsavedChanges ? '当前没有需要保存的改动' : undefined}
          type="button"
        >
          <Save size={17} strokeWidth={1.8} aria-hidden="true" />
          {saveMutation.isPending ? '保存中' : '保存设置'}
        </button>
      </section>

      <div className="admin-workspace admin-workspace--two">
        <section className="admin-panel admin-panel--editor">
          <div className="section-heading section-heading--editor">
            <div className="editor-status-bar">
              <span>公开资料</span>
              {hasUnsavedChanges ? (
                <span className="unsaved-pill">未保存修改</span>
              ) : (
                <span className="saved-pill">
                  {isLoading ? '加载中' : '已同步'}
                </span>
              )}
            </div>
            <small className="editor-shortcut-hint">Ctrl / ⌘ + S 快捷保存</small>
          </div>
          {isError ? <p className="form-error">设置加载失败</p> : null}
          <div className="admin-tabs" role="tablist" aria-label="站点资料分区">
            {(Object.keys(settingSectionLabels) as SettingSection[]).map(
              (section) => (
                <button
                  aria-selected={activeSection === section}
                  className={
                    activeSection === section ? 'admin-tab active' : 'admin-tab'
                  }
                  key={section}
                  onClick={() => setActiveSection(section)}
                  role="tab"
                  type="button"
                >
                  {settingSectionLabels[section]}
                </button>
              ),
            )}
          </div>
          <form
            className="content-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (session && hasUnsavedChanges && !saveMutation.isPending) {
                saveMutation.mutate()
              }
            }}
          >
            {activeSection === 'profile' ? (
              <>
                <div className="form-grid form-grid--two">
                  <label>
                    站点标题
                    <input
                      onChange={(event) =>
                        updateForm('title', event.target.value)
                      }
                      value={form.title}
                    />
                  </label>
                  <label>
                    站点所有者
                    <input
                      onChange={(event) =>
                        updateForm('owner', event.target.value)
                      }
                      value={form.owner}
                    />
                  </label>
                </div>
                <label>
                  头像 URL
                  <input
                    onChange={(event) =>
                      updateForm('avatarUrl', event.target.value)
                    }
                    placeholder="/default-avatar.svg 或外部图片地址"
                    value={form.avatarUrl}
                  />
                </label>
                <label>
                  首页描述
                  <textarea
                    onChange={(event) =>
                      updateForm('description', event.target.value)
                    }
                    rows={3}
                    value={form.description}
                  />
                </label>
                <label>
                  引文
                  <textarea
                    onChange={(event) =>
                      updateForm('quote', event.target.value)
                    }
                    rows={2}
                    value={form.quote}
                  />
                </label>
              </>
            ) : null}
            {activeSection === 'musings' ? (
              <div className="field-group">
                <span className="field-label">首页碎念</span>
                <div className="musing-editor-list">
                  {form.musings.slice(0, 2).map((musing, index) => (
                    <div className="musing-editor" key={index}>
                      <label>
                        内容
                        <textarea
                          onChange={(event) =>
                            updateMusing(index, 'content', event.target.value)
                          }
                          rows={2}
                          value={musing.content}
                        />
                      </label>
                      <label>
                        日期
                        <input
                          onChange={(event) =>
                            updateMusing(index, 'date', event.target.value)
                          }
                          value={musing.date}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {activeSection === 'social' ? (
              <div className="field-group">
                <div className="field-label-row">
                  <span className="field-label">首页社交入口</span>
                  <button
                    className="text-button text-button--secondary text-button--sm"
                    onClick={addSocialLink}
                    type="button"
                  >
                    <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                    添加入口
                  </button>
                </div>
                <div className="musing-editor-list">
                  {form.socialLinks.map((link, index) => (
                    <div className="social-link-editor" key={index}>
                      <label>
                        名称
                        <input
                          onChange={(event) =>
                            updateSocialLink(index, 'label', event.target.value)
                          }
                          value={link.label}
                        />
                      </label>
                      <label>
                        URL
                        <input
                          onChange={(event) =>
                            updateSocialLink(index, 'url', event.target.value)
                          }
                          value={link.url}
                        />
                      </label>
                      <button
                        aria-label={`删除 ${link.label || '社交入口'}`}
                        className="icon-button social-link-editor__remove"
                        onClick={() => removeSocialLink(index)}
                        type="button"
                      >
                        <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {form.socialLinks.length === 0 ? (
                    <p className="empty-state">还没有社交入口。</p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </form>
        </section>

        <section className="admin-panel admin-panel--preview">
          <div className="section-heading">
            <span>实时预览</span>
            <small>
              <SlidersHorizontal size={14} strokeWidth={1.8} aria-hidden="true" />
              当前值
            </small>
          </div>
          <div className="settings-preview">
            <CachedAvatarImage
              alt={`${form.owner || '站点'} 的头像`}
              className="settings-preview__avatar"
              src={form.avatarUrl}
            />
            <span>
              <strong>{form.title || '未命名站点'}</strong>
              <small>{form.owner || '未填写所有者'}</small>
            </span>
            <p>{form.description || '暂无首页描述'}</p>
            {form.quote ? <small>{form.quote}</small> : null}
            <div className="musing-list settings-musings">
              {form.musings.slice(0, 2).map((musing, index) => (
                <div className="musing-item" key={index}>
                  <p>{musing.content}</p>
                  <small>{musing.date}</small>
                </div>
              ))}
            </div>
          </div>
          <div className="admin-note-list">
            {form.socialLinks.map((link, index) => (
              <p key={`${index}-${link.label}`}>
                {link.label || '未命名入口'}：{link.url || '未填写链接'}
              </p>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
