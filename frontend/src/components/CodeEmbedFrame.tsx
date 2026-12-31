import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Code2, Copy, Eye, Maximize2, RotateCcw, X } from 'lucide-react'

import { API_BASE_URL } from '../api/config.ts'
import type { PostCodePayload, PostEmbedChrome } from '../features/content/embedTypes.ts'

export type CodeEmbedRuntimeError = {
  message: string
  line?: number
  column?: number
}

export type CodeEmbedFrameProps = {
  payload: PostCodePayload
  title?: string
  chrome?: PostEmbedChrome
  variant?: 'embed' | 'document' | 'preview'
  reloadToken?: number
  className?: string
  onRuntimeError?: (error: CodeEmbedRuntimeError | null) => void
}

type SandboxMessage =
  | { type: 'sandbox:ready'; instanceId?: unknown }
  | { type: 'sandbox:resize'; instanceId?: unknown; height?: unknown }
  | { type: 'sandbox:error'; instanceId?: unknown; message?: unknown; line?: unknown; column?: unknown }

type SourceTab = { id: 'html' | 'css' | 'js' | 'cdn'; label: string; content: string }

const SANDBOX_PERMISSIONS =
  'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads'
const MIN_FRAME_HEIGHT = 48
const MAX_FRAME_HEIGHT = 10000
const DEFAULT_EMBED_HEIGHT = 240
const DEFAULT_DOCUMENT_HEIGHT = 360
const SITE_API_MEDIA_RE = /(^|["'(\s,=])(\/?api\/(?:public\/posts|admin\/files)\/)/g

const BLOG_THEME_TOKENS = [
  '--surface-paper', '--surface-glass', '--surface-panel', '--shadow-whisper',
  '--color-neutral-1', '--color-neutral-2', '--color-neutral-3', '--color-neutral-4',
  '--color-neutral-5', '--color-neutral-6', '--color-neutral-7', '--color-neutral-8',
  '--color-neutral-9', '--color-neutral-10', '--color-accent', '--color-info',
  '--color-success', '--color-warning', '--color-error', '--color-border',
  '--selection-bg', '--selection-color', '--font-sans', '--font-serif',
  '--font-prose', '--font-mono', '--ease-out-quart', '--ease-standard',
] as const

export function CodeEmbedFrame({
  payload,
  title,
  chrome = 'card',
  variant = 'embed',
  reloadToken = 0,
  className,
  onRuntimeError,
}: CodeEmbedFrameProps) {
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '') || 'embed'
  const [resetCount, setResetCount] = useState(0)
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [errorState, setErrorState] = useState<{ key: string; error: CodeEmbedRuntimeError | null }>({
    key: '',
    error: null,
  })
  const onRuntimeErrorRef = useRef(onRuntimeError)

  useEffect(() => {
    onRuntimeErrorRef.current = onRuntimeError
  }, [onRuntimeError])

  const payloadHash = useMemo(
    () =>
      hashContent(
        JSON.stringify({
          html: payload.html,
          css: payload.css,
          js: payload.js,
          js_module: payload.js_module,
          external_styles: payload.external_styles ?? [],
          external_scripts: payload.external_scripts ?? [],
          inherit_theme: payload.inherit_theme,
        }),
      ),
    [
      payload.css,
      payload.external_scripts,
      payload.external_styles,
      payload.html,
      payload.inherit_theme,
      payload.js,
      payload.js_module,
    ],
  )

  const instanceId = `sandbox-${baseId}-${payloadHash}-${reloadToken}-${resetCount}`
  const activeViewportId = isFullscreen ? `${instanceId}-fs` : instanceId
  const displayTitle = title?.trim() || '交互预览'
  const defaultHeight = variant === 'document' ? DEFAULT_DOCUMENT_HEIGHT : DEFAULT_EMBED_HEIGHT
  const runtimeError = errorState.key === activeViewportId ? errorState.error : null

  useEffect(() => {
    onRuntimeErrorRef.current?.(null)
  }, [activeViewportId])

  useEffect(() => {
    if (!isFullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isFullscreen])

  function handleSandboxError(error: CodeEmbedRuntimeError) {
    setErrorState({ key: activeViewportId, error })
    onRuntimeErrorRef.current?.(error)
  }

  function handleReset() {
    setResetCount((count) => count + 1)
    setViewMode('preview')
  }

  if (variant !== 'embed' || chrome !== 'card') {
    const modeClass = `code-embed code-embed--${variant === 'embed' ? 'bare' : variant}`
    return (
      <div className={className ? `${modeClass} ${className}` : modeClass}>
        <SandboxViewport
          defaultHeight={defaultHeight}
          frameTitle={displayTitle}
          instanceId={instanceId}
          key={instanceId}
          onError={handleSandboxError}
          payload={payload}
        />
      </div>
    )
  }

  return (
    <>
      <section className={className ? `code-embed code-embed--card ${className}` : 'code-embed code-embed--card'}>
        <header className="code-embed__header">
          <span className="code-embed__title">{displayTitle}</span>
          <div className="code-embed__actions">
            <div className="code-embed__segment" role="group" aria-label="视图切换">
              <button
                aria-pressed={viewMode === 'preview'}
                className={viewMode === 'preview' ? 'code-embed__btn is-active' : 'code-embed__btn'}
                onClick={() => setViewMode('preview')}
                type="button"
              >
                <Eye size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>效果</span>
              </button>
              <button
                aria-pressed={viewMode === 'source'}
                className={viewMode === 'source' ? 'code-embed__btn is-active' : 'code-embed__btn'}
                onClick={() => setViewMode('source')}
                type="button"
              >
                <Code2 size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>源码</span>
              </button>
            </div>
            <button aria-label="重置运行" className="code-embed__btn" onClick={handleReset} title="重置运行" type="button">
              <RotateCcw size={13} strokeWidth={1.9} aria-hidden="true" />
              <span>重置</span>
            </button>
            <button aria-label="全屏查看" className="code-embed__btn" onClick={() => setIsFullscreen(true)} title="全屏查看" type="button">
              <Maximize2 size={13} strokeWidth={1.9} aria-hidden="true" />
              <span>全屏</span>
            </button>
          </div>
        </header>

        <div className="code-embed__stage" hidden={viewMode !== 'preview'}>
          {isFullscreen ? (
            <div className="code-embed__fullscreen-placeholder">正在全屏查看中，按 Esc 可返回文章</div>
          ) : (
            <SandboxViewport
              defaultHeight={defaultHeight}
              frameTitle={displayTitle}
              instanceId={instanceId}
              key={instanceId}
              onError={handleSandboxError}
              payload={payload}
            />
          )}
        </div>

        {viewMode === 'source' ? <EmbedSourcePanel payload={payload} /> : null}

        {runtimeError ? (
          <div className="code-embed__error" role="alert">
            运行错误：{runtimeError.message}
            {runtimeError.line ? `（第 ${runtimeError.line} 行）` : ''}
          </div>
        ) : null}
      </section>

      {isFullscreen
        ? createPortal(
            <div
              aria-label={`${displayTitle} 全屏预览`}
              aria-modal="true"
              className="code-embed-fullscreen"
              onClick={(event) => {
                if (event.target === event.currentTarget) setIsFullscreen(false)
              }}
              role="dialog"
            >
              <div className="code-embed-fullscreen__panel">
                <div className="code-embed__header">
                  <span className="code-embed__title">{displayTitle}</span>
                  <div className="code-embed__actions">
                    <button aria-label="重置运行" className="code-embed__btn" onClick={handleReset} type="button">
                      <RotateCcw size={13} strokeWidth={1.9} aria-hidden="true" />
                      <span>重置</span>
                    </button>
                    <button aria-label="关闭全屏" className="code-embed__btn" onClick={() => setIsFullscreen(false)} type="button">
                      <X size={14} strokeWidth={2} aria-hidden="true" />
                      <span>关闭</span>
                    </button>
                  </div>
                </div>
                <div className="code-embed-fullscreen__stage">
                  <SandboxViewport
                    defaultHeight={defaultHeight}
                    fillParent
                    frameTitle={displayTitle}
                    instanceId={`${instanceId}-fs`}
                    key={`${instanceId}-fs`}
                    onError={handleSandboxError}
                    payload={payload}
                  />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

function EmbedSourcePanel({ payload }: { payload: PostCodePayload }) {
  const tabs = useMemo(() => buildSourceTabs(payload), [payload])
  const [activeId, setActiveId] = useState<SourceTab['id']>('html')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const timerRef = useRef<number>(0)

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const currentTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0] ?? null
  if (!currentTab) {
    return <div className="code-embed__empty">当前组件暂无源码内容</div>
  }

  async function handleCopy(tab: SourceTab) {
    try {
      await navigator.clipboard.writeText(tab.content)
      setCopiedId(tab.id)
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      setCopiedId(null)
    }
  }

  return (
    <div className="code-embed__source">
      <div className="code-embed__source-bar">
        <div className="code-embed__tabs" role="tablist" aria-label="源码分区">
          {tabs.map((tab) => (
            <button
              aria-selected={currentTab.id === tab.id}
              className={currentTab.id === tab.id ? 'code-embed__tab is-active' : 'code-embed__tab'}
              key={tab.id}
              onClick={() => setActiveId(tab.id)}
              role="tab"
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          className="code-embed__copy"
          data-copied={copiedId === currentTab.id ? 'true' : undefined}
          onClick={() => void handleCopy(currentTab)}
          type="button"
        >
          {copiedId === currentTab.id ? (
            <>
              <Check size={13} strokeWidth={2} aria-hidden="true" />
              <span>已复制</span>
            </>
          ) : (
            <>
              <Copy size={13} strokeWidth={1.9} aria-hidden="true" />
              <span>复制</span>
            </>
          )}
        </button>
      </div>
      <pre className="code-embed__code">
        <code>{currentTab.content}</code>
      </pre>
    </div>
  )
}

type SandboxViewportProps = {
  instanceId: string
  payload: PostCodePayload
  frameTitle: string
  defaultHeight: number
  fillParent?: boolean
  onError: (error: CodeEmbedRuntimeError) => void
}

function SandboxViewport({
  instanceId,
  payload,
  frameTitle,
  defaultHeight,
  fillParent = false,
  onError,
}: SandboxViewportProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const payloadRef = useRef(payload)
  const onErrorRef = useRef(onError)
  const [measuredHeight, setMeasuredHeight] = useState<number>(defaultHeight)

  useEffect(() => {
    payloadRef.current = payload
  }, [payload])

  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      const frameWindow = iframeRef.current?.contentWindow
      if (!frameWindow || event.source !== frameWindow) return
      const data = event.data as SandboxMessage | null | undefined
      if (!data || typeof data !== 'object' || data.instanceId !== instanceId) return

      if (data.type === 'sandbox:ready') {
        const current = payloadRef.current
        const apiBase = resolveAbsoluteApiBase()
        frameWindow.postMessage(
          {
            type: 'sandbox:render',
            instanceId,
            html: rewriteRelativeSiteUrls(current.html, apiBase),
            css: rewriteRelativeSiteUrls(current.css, apiBase),
            js: current.js,
            jsModule: current.js_module,
            externalStyles: current.external_styles ?? [],
            externalScripts: current.external_scripts ?? [],
            inheritTheme: current.inherit_theme,
            themeTokens: current.inherit_theme ? collectBlogThemeTokens() : {},
          },
          '*',
        )
        return
      }
      if (data.type === 'sandbox:resize') {
        const nextHeight = clampFrameHeight(data.height)
        if (nextHeight !== null) setMeasuredHeight(nextHeight)
        return
      }
      if (data.type === 'sandbox:error') {
        onErrorRef.current({
          message: typeof data.message === 'string' && data.message.trim() ? data.message.trim() : '沙箱脚本运行异常',
          line: typeof data.line === 'number' ? data.line : undefined,
          column: typeof data.column === 'number' ? data.column : undefined,
        })
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [instanceId])

  const resolvedHeight = clampFrameHeight(payload.height) ?? measuredHeight

  return (
    <iframe
      className="code-embed__frame"
      ref={iframeRef}
      sandbox={SANDBOX_PERMISSIONS}
      src={`/embed-sandbox.html?id=${encodeURIComponent(instanceId)}`}
      style={fillParent ? undefined : { height: `${resolvedHeight}px` }}
      title={frameTitle}
    />
  )
}

function resolveAbsoluteApiBase(): string {
  const trimmed = API_BASE_URL.replace(/\/+$/, '')
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return new URL(trimmed || '/api', window.location.origin).href.replace(/\/+$/, '')
  }
  return trimmed || '/api'
}

function rewriteRelativeSiteUrls(content: string, absoluteApiBase: string): string {
  if (!content) return content
  return content.replace(
    SITE_API_MEDIA_RE,
    (_, prefix: string, matchedPath: string) => {
      const normalized = matchedPath.startsWith('/') ? matchedPath : `/${matchedPath}`
      return `${prefix}${absoluteApiBase}${normalized.slice('/api'.length)}`
    },
  )
}

function collectBlogThemeTokens(): Record<string, string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {}
  const computed = window.getComputedStyle(document.documentElement)
  const tokens: Record<string, string> = {}
  for (const token of BLOG_THEME_TOKENS) {
    const value = computed.getPropertyValue(token).trim()
    if (value) tokens[token] = value
  }
  return tokens
}

function clampFrameHeight(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return Math.min(MAX_FRAME_HEIGHT, Math.max(MIN_FRAME_HEIGHT, Math.ceil(value)))
}

function buildSourceTabs(payload: PostCodePayload): SourceTab[] {
  const tabs: SourceTab[] = []
  if (payload.html.trim()) tabs.push({ id: 'html', label: 'HTML', content: payload.html })
  if (payload.css.trim()) tabs.push({ id: 'css', label: 'CSS', content: payload.css })
  if (payload.js.trim()) {
    tabs.push({ id: 'js', label: payload.js_module ? 'JS (ESM)' : 'JS', content: payload.js })
  }
  const styles = (payload.external_styles ?? []).map((item) => item.trim()).filter(Boolean)
  const scripts = (payload.external_scripts ?? []).map((item) => item.trim()).filter(Boolean)
  if (styles.length > 0 || scripts.length > 0) {
    const sections = [
      styles.length > 0 ? `# 外部样式\n${styles.join('\n')}` : '',
      scripts.length > 0 ? `# 外部脚本\n${scripts.join('\n')}` : '',
    ].filter(Boolean)
    tabs.push({ id: 'cdn', label: '外部 CDN', content: sections.join('\n\n') })
  }
  return tabs
}

function hashContent(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 16777619)
    h2 = Math.imul(h2 ^ (ch + i), 2246822519)
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`
}
