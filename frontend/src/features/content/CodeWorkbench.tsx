import {
  AlertTriangle,
  Check,
  Globe,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react'
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import {
  CodeEmbedFrame,
  type CodeEmbedRuntimeError,
} from '../../components/CodeEmbedFrame.tsx'
import {
  isCodePayloadEmpty,
  isValidExternalUrl,
  MAX_EMBED_HEIGHT,
  MAX_EXTERNAL_RESOURCES,
  MIN_EMBED_HEIGHT,
} from './postForm.ts'

import type { PostCodePayload } from './types.ts'

export type CodeWorkbenchProps = {
  value: PostCodePayload
  onChange: (next: PostCodePayload) => void
  disabled?: boolean
  mode: 'embed' | 'document'
}

type CodeTab = 'html' | 'css' | 'js' | 'cdn'
type AssetKind = 'external_styles' | 'external_scripts'

type CdnPreset = {
  id: string
  label: string
  field: AssetKind
  url: string
}

const CDN_PRESETS: CdnPreset[] = [
  {
    id: 'tailwind',
    label: 'Tailwind Play CDN',
    field: 'external_scripts',
    url: 'https://cdn.tailwindcss.com',
  },
  {
    id: 'echarts',
    label: 'ECharts',
    field: 'external_scripts',
    url: 'https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js',
  },
  {
    id: 'three',
    label: 'Three.js',
    field: 'external_scripts',
    url: 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js',
  },
  {
    id: 'chartjs',
    label: 'Chart.js',
    field: 'external_scripts',
    url: 'https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js',
  },
  {
    id: 'animate-css',
    label: 'Animate.css',
    field: 'external_styles',
    url: 'https://cdn.jsdelivr.net/npm/animate.css@4/animate.min.css',
  },
]

const CODE_PLACEHOLDERS: Record<'html' | 'css' | 'js', string> = {
  html: '<!-- 输入 HTML 结构片段或页面主体内容 -->',
  css: '/* 输入样式代码，开启主题继承时可使用 var(--color-accent) 等变量 */',
  js: '// 输入交互脚本，支持现代 ES 语法与 DOM 操作',
}

export function CodeWorkbench({
  value,
  onChange,
  disabled = false,
  mode,
}: CodeWorkbenchProps) {
  const defaultFixedHeight = mode === 'document' ? 560 : 360
  const [activeTab, setActiveTab] = useState<CodeTab>('html')
  const [debouncedValue, setDebouncedValue] = useState<PostCodePayload>(value)
  const [reloadToken, setReloadToken] = useState(0)
  const [runtimeError, setRuntimeError] =
    useState<CodeEmbedRuntimeError | null>(null)
  const [heightDraft, setHeightDraft] = useState<string | null>(null)
  const [lastFixedHeight, setLastFixedHeight] = useState<number>(
    value.height ?? defaultFixedHeight,
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedValue(value)
      if (isCodePayloadEmpty(value)) {
        setRuntimeError(null)
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [value])

  const cdnCount =
    value.external_styles.filter((url) => url.trim().length > 0).length +
    value.external_scripts.filter((url) => url.trim().length > 0).length
  const hasInvalidCdn =
    value.external_styles.some(
      (url) => url.trim().length > 0 && !isValidExternalUrl(url),
    ) ||
    value.external_scripts.some(
      (url) => url.trim().length > 0 && !isValidExternalUrl(url),
    )
  const heightOutOfRange =
    value.height !== null &&
    (!Number.isFinite(value.height) ||
      value.height < MIN_EMBED_HEIGHT ||
      value.height > MAX_EMBED_HEIGHT)
  const previewIsEmpty = isCodePayloadEmpty(debouncedValue)

  function handleCodeKeyDown(
    field: 'html' | 'css' | 'js',
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (event.key !== 'Tab') {
      return
    }
    event.preventDefault()
    const target = event.currentTarget
    const start = target.selectionStart
    const end = target.selectionEnd
    const currentText = value[field]

    if (event.shiftKey) {
      const lineStart = currentText.lastIndexOf('\n', start - 1) + 1
      if (currentText.slice(lineStart, lineStart + 2) === '  ') {
        const nextText = `${currentText.slice(0, lineStart)}${currentText.slice(lineStart + 2)}`
        onChange({ ...value, [field]: nextText })
        const nextStart = Math.max(lineStart, start - 2)
        const nextEnd = Math.max(lineStart, end - 2)
        window.requestAnimationFrame(() => {
          target.setSelectionRange(nextStart, nextEnd)
        })
      }
      return
    }

    const nextText = `${currentText.slice(0, start)}  ${currentText.slice(end)}`
    onChange({ ...value, [field]: nextText })
    const cursor = start + 2
    window.requestAnimationFrame(() => {
      target.setSelectionRange(cursor, cursor)
    })
  }

  function addAssetUrl(field: AssetKind, initialUrl = '') {
    if (disabled) {
      return
    }
    const list = value[field]
    if (list.length >= MAX_EXTERNAL_RESOURCES) {
      return
    }
    if (initialUrl && list.some((item) => item.trim() === initialUrl)) {
      return
    }
    onChange({ ...value, [field]: [...list, initialUrl] })
  }

  function updateAssetUrl(field: AssetKind, index: number, nextUrl: string) {
    const nextList = value[field].map((item, idx) =>
      idx === index ? nextUrl : item,
    )
    onChange({ ...value, [field]: nextList })
  }

  function removeAssetUrl(field: AssetKind, index: number) {
    const nextList = value[field].filter((_, idx) => idx !== index)
    onChange({ ...value, [field]: nextList })
  }

  function handleHeightModeChange(isFixed: boolean) {
    if (disabled) {
      return
    }
    if (!isFixed) {
      if (
        value.height !== null &&
        value.height >= MIN_EMBED_HEIGHT &&
        value.height <= MAX_EMBED_HEIGHT
      ) {
        setLastFixedHeight(value.height)
      }
      setHeightDraft(null)
      onChange({ ...value, height: null })
      return
    }
    const nextHeight =
      value.height !== null &&
      value.height >= MIN_EMBED_HEIGHT &&
      value.height <= MAX_EMBED_HEIGHT
        ? value.height
        : lastFixedHeight
    onChange({ ...value, height: nextHeight })
  }

  function handleRerunPreview() {
    setDebouncedValue(value)
    setRuntimeError(null)
    setReloadToken((token) => token + 1)
  }

  return (
    <div
      className={`code-workbench code-workbench--${mode}`}
    >
      <div className="code-workbench__editor">
        <div
          aria-label="代码编辑标签页"
          className="code-workbench__tabs"
          role="tablist"
        >
          {(['html', 'css', 'js'] as const).map((tab) => {
            const hasContent = value[tab].trim().length > 0
            return (
              <button
                aria-selected={activeTab === tab}
                className={
                  activeTab === tab
                    ? 'code-workbench__tab active'
                    : 'code-workbench__tab'
                }
                key={tab}
                onClick={() => setActiveTab(tab)}
                role="tab"
                type="button"
              >
                <span>{tab.toUpperCase()}</span>
                {hasContent ? (
                  <span
                    aria-hidden="true"
                    className="code-workbench__dot"
                  />
                ) : null}
              </button>
            )
          })}
          <button
            aria-selected={activeTab === 'cdn'}
            className={
              activeTab === 'cdn'
                ? 'code-workbench__tab active'
                : 'code-workbench__tab'
            }
            onClick={() => setActiveTab('cdn')}
            role="tab"
            type="button"
          >
            <Globe size={14} strokeWidth={1.8} aria-hidden="true" />
            <span>外部 CDN</span>
            {cdnCount > 0 ? (
              <span
                className={
                  hasInvalidCdn
                    ? 'code-workbench__badge code-workbench__badge--error'
                    : 'code-workbench__badge'
                }
              >
                {cdnCount}
              </span>
            ) : null}
          </button>
        </div>

        <div className="code-workbench__panel">
          {activeTab === 'js' ? (
            <div className="code-workbench__js-bar">
              <label className="code-workbench__toggle">
                <input
                  checked={value.js_module}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange({ ...value, js_module: event.target.checked })
                  }
                  type="checkbox"
                />
                <span>ES Module (type=&quot;module&quot;)</span>
              </label>
              <small>启用后可在脚本中直接使用 import 引入现代 CDN 模块</small>
            </div>
          ) : null}

          {activeTab === 'cdn' ? (
            <div className="code-workbench__cdn-panel">
              <div className="code-workbench__cdn-presets">
                <span>快捷添加常用库</span>
                <div className="code-workbench__preset-list">
                  {CDN_PRESETS.map((preset) => {
                    const alreadyAdded = value[preset.field].some(
                      (item) => item.trim() === preset.url,
                    )
                    const reachedLimit =
                      value[preset.field].length >= MAX_EXTERNAL_RESOURCES
                    return (
                      <button
                        className={
                          alreadyAdded
                            ? 'admin-chip active code-workbench__preset-btn'
                            : 'admin-chip code-workbench__preset-btn'
                        }
                        disabled={disabled || alreadyAdded || reachedLimit}
                        key={preset.id}
                        onClick={() => addAssetUrl(preset.field, preset.url)}
                        type="button"
                      >
                        {alreadyAdded ? (
                          <Check size={13} strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Plus size={13} strokeWidth={2} aria-hidden="true" />
                        )}
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <CdnAssetGroup
                addLabel="添加外部 CSS"
                disabled={disabled}
                emptyHint="暂未添加外部样式表（仅支持 https:// 链接）"
                onAdd={() => addAssetUrl('external_styles')}
                onRemove={(index) => removeAssetUrl('external_styles', index)}
                onUpdate={(index, nextUrl) =>
                  updateAssetUrl('external_styles', index, nextUrl)
                }
                placeholder="https://cdn.jsdelivr.net/npm/..."
                title="外部 CSS 样式"
                urls={value.external_styles}
              />

              <CdnAssetGroup
                addLabel="添加外部 JS"
                disabled={disabled}
                emptyHint="暂未添加外部脚本（仅支持 https:// 链接）"
                onAdd={() => addAssetUrl('external_scripts')}
                onRemove={(index) => removeAssetUrl('external_scripts', index)}
                onUpdate={(index, nextUrl) =>
                  updateAssetUrl('external_scripts', index, nextUrl)
                }
                placeholder="https://cdn.jsdelivr.net/npm/..."
                title="外部 JS 脚本"
                urls={value.external_scripts}
              />
            </div>
          ) : (
            <textarea
              aria-label={`${activeTab.toUpperCase()} 代码编辑器`}
              autoCapitalize="off"
              autoCorrect="off"
              className="code-workbench__textarea"
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, [activeTab]: event.target.value })
              }
              onKeyDown={(event) => handleCodeKeyDown(activeTab, event)}
              placeholder={CODE_PLACEHOLDERS[activeTab]}
              rows={mode === 'document' ? 16 : 12}
              spellCheck={false}
              value={value[activeTab]}
            />
          )}
        </div>

        <div className="code-workbench__config">
          <div className="code-workbench__height-group">
            <span className="code-workbench__config-label">高度模式</span>
            <div
              aria-label="高度模式切换"
              className="code-workbench__segmented"
              role="group"
            >
              <button
                aria-pressed={value.height === null}
                className={
                  value.height === null
                    ? 'code-workbench__seg-btn active'
                    : 'code-workbench__seg-btn'
                }
                disabled={disabled}
                onClick={() => handleHeightModeChange(false)}
                type="button"
              >
                自动撑高
              </button>
              <button
                aria-pressed={value.height !== null}
                className={
                  value.height !== null
                    ? 'code-workbench__seg-btn active'
                    : 'code-workbench__seg-btn'
                }
                disabled={disabled}
                onClick={() => handleHeightModeChange(true)}
                type="button"
              >
                固定像素
              </button>
            </div>
            {value.height !== null ? (
              <div className="code-workbench__height-input-wrap">
                <input
                  aria-label="固定高度像素值"
                  className={
                    heightOutOfRange
                      ? 'code-workbench__height-input is-invalid'
                      : 'code-workbench__height-input'
                  }
                  disabled={disabled}
                  max={MAX_EMBED_HEIGHT}
                  min={MIN_EMBED_HEIGHT}
                  onBlur={() => {
                    setHeightDraft(null)
                    if (
                      value.height === null ||
                      !Number.isFinite(value.height)
                    ) {
                      onChange({ ...value, height: lastFixedHeight })
                    }
                  }}
                  onChange={(event) => {
                    const text = event.target.value
                    setHeightDraft(text)
                    const parsed = Number(text)
                    if (text.trim() !== '' && Number.isFinite(parsed)) {
                      onChange({ ...value, height: Math.round(parsed) })
                    }
                  }}
                  onFocus={() =>
                    setHeightDraft(
                      value.height === null ? '' : String(value.height),
                    )
                  }
                  step={10}
                  type="number"
                  value={
                    heightDraft ??
                    (value.height === null ? '' : String(value.height))
                  }
                />
                <span>px</span>
              </div>
            ) : null}
          </div>

          <label className="code-workbench__toggle">
            <input
              checked={value.inherit_theme}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, inherit_theme: event.target.checked })
              }
              type="checkbox"
            />
            <span>继承博客主题变量</span>
          </label>
        </div>

        {heightOutOfRange ? (
          <p className="code-workbench__field-error">
            固定高度须在 {MIN_EMBED_HEIGHT}–{MAX_EMBED_HEIGHT}px 之间
          </p>
        ) : null}
      </div>

      <div className="code-workbench__preview">
        <div className="code-workbench__preview-bar">
          <div className="code-workbench__preview-title">
            <span>实时预览</span>
            <small>350ms 防抖沙箱运行</small>
          </div>
          <button
            className="text-button text-button--ghost text-button--sm"
            onClick={handleRerunPreview}
            title="重新运行沙箱代码"
            type="button"
          >
            <RotateCw size={14} strokeWidth={1.8} aria-hidden="true" />
            重跑
          </button>
        </div>

        <div className="code-workbench__preview-stage">
          {previewIsEmpty ? (
            <p className="code-workbench__preview-empty">
              在左侧编写 HTML、CSS 或 JS 代码后，此处将自动渲染实时沙箱预览。
            </p>
          ) : (
            <CodeEmbedFrame
              chrome="bare"
              onRuntimeError={setRuntimeError}
              payload={debouncedValue}
              reloadToken={reloadToken}
              variant="preview"
            />
          )}
        </div>

        {!previewIsEmpty && runtimeError ? (
          <div className="code-workbench__error" role="alert">
            <AlertTriangle size={15} strokeWidth={1.8} aria-hidden="true" />
            <div className="code-workbench__error-body">
              <strong>沙箱运行错误</strong>
              <span>
                {runtimeError.message}
                {runtimeError.line !== undefined
                  ? `（第 ${runtimeError.line} 行${
                      runtimeError.column !== undefined
                        ? `，第 ${runtimeError.column} 列`
                        : ''
                    }）`
                  : ''}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

type CdnAssetGroupProps = {
  title: string
  addLabel: string
  emptyHint: string
  placeholder: string
  urls: string[]
  disabled: boolean
  onAdd: () => void
  onUpdate: (index: number, nextUrl: string) => void
  onRemove: (index: number) => void
}

function CdnAssetGroup({
  title,
  addLabel,
  emptyHint,
  placeholder,
  urls,
  disabled,
  onAdd,
  onUpdate,
  onRemove,
}: CdnAssetGroupProps) {
  return (
    <div className="code-workbench__cdn-group">
      <div className="code-workbench__cdn-head">
        <strong>
          {title}（{urls.length}/{MAX_EXTERNAL_RESOURCES}）
        </strong>
        <button
          className="text-button text-button--secondary text-button--sm"
          disabled={disabled || urls.length >= MAX_EXTERNAL_RESOURCES}
          onClick={onAdd}
          type="button"
        >
          <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
          {addLabel}
        </button>
      </div>
      {urls.length === 0 ? (
        <p className="code-workbench__cdn-empty">{emptyHint}</p>
      ) : (
        <div className="code-workbench__cdn-list">
          {urls.map((url, index) => {
            const invalid =
              url.trim().length > 0 && !isValidExternalUrl(url)
            return (
              <div className="code-workbench__cdn-item" key={index}>
                <div className="code-workbench__cdn-row">
                  <input
                    aria-label={`${title} ${index + 1}`}
                    className={
                      invalid
                        ? 'code-workbench__cdn-input is-invalid'
                        : 'code-workbench__cdn-input'
                    }
                    disabled={disabled}
                    onChange={(event) => onUpdate(index, event.target.value)}
                    placeholder={placeholder}
                    type="url"
                    value={url}
                  />
                  <button
                    aria-label={`删除${title} ${index + 1}`}
                    className="icon-button code-workbench__cdn-remove"
                    disabled={disabled}
                    onClick={() => onRemove(index)}
                    title="删除此链接"
                    type="button"
                  >
                    <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
                {invalid ? (
                  <small className="code-workbench__field-error">
                    链接格式无效，仅允许以 https:// 开头的完整地址
                  </small>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
