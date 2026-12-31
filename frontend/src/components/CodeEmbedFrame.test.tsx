import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  EMBED_KEY_PATTERN,
  createEmptyCodePayload,
  createEmptyEmbedBlock,
  type PostCodePayload,
} from '../features/content/embedTypes.ts'
import { CodeEmbedFrame } from './CodeEmbedFrame.tsx'

function buildPayload(overrides: Partial<PostCodePayload> = {}): PostCodePayload {
  return {
    ...createEmptyCodePayload(),
    html: '<div class="demo"><img src="/api/public/posts/hello/files/1/render" alt="demo" /><img src="api/public/posts/hello/files/3/render" alt="rel" /></div>',
    css: '.demo { background: url("/api/admin/files/2/preview"); }',
    js: 'console.log("ok")',
    ...overrides,
  }
}

function getInstanceId(iframe: HTMLIFrameElement): string {
  const src = iframe.getAttribute('src') ?? ''
  const url = new URL(src, window.location.origin)
  return url.searchParams.get('id') ?? ''
}

function dispatchSandboxMessage(
  source: Window | null,
  data: Record<string, unknown>,
) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        source,
      }),
    )
  })
}

describe('CodeEmbedFrame', () => {
  beforeEach(() => {
    document.documentElement.style.setProperty('--color-accent', '#c56473')
    document.documentElement.style.setProperty('--font-prose', '"Inter Variable", sans-serif')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    document.documentElement.style.removeProperty('--color-accent')
    document.documentElement.style.removeProperty('--font-prose')
    document.body.style.overflow = ''
  })

  it('强制隔离沙箱权限且绝不包含 allow-same-origin', () => {
    const { container } = render(
      <CodeEmbedFrame payload={buildPayload()} title="交互卡片" />,
    )

    const iframe = container.querySelector('iframe')
    expect(iframe).not.toBeNull()

    const sandboxAttr = iframe?.getAttribute('sandbox') ?? ''
    const tokens = sandboxAttr.split(/\s+/).filter(Boolean)
    expect(tokens).toContain('allow-scripts')
    expect(tokens).toContain('allow-forms')
    expect(tokens).toContain('allow-popups')
    expect(tokens).not.toContain('allow-same-origin')
    expect(iframe?.getAttribute('src')).toMatch(/^\/embed-sandbox\.html\?id=/)
  })

  it('在收到 sandbox:ready 握手后发送渲染数据并补全站内绝对路径与主题令牌', () => {
    const { container } = render(
      <CodeEmbedFrame payload={buildPayload()} title="图片示例" />,
    )

    const iframe = container.querySelector('iframe') as HTMLIFrameElement
    const frameWindow = iframe.contentWindow as Window
    const postMessageSpy = vi
      .spyOn(frameWindow, 'postMessage')
      .mockImplementation(() => {})
    const instanceId = getInstanceId(iframe)

    // 来源不匹配或 instanceId 不匹配的消息应被忽略
    dispatchSandboxMessage(window, { type: 'sandbox:ready', instanceId })
    dispatchSandboxMessage(frameWindow, {
      type: 'sandbox:ready',
      instanceId: 'wrong-id',
    })
    expect(postMessageSpy).not.toHaveBeenCalled()

    // 合法握手消息应触发 sandbox:render
    dispatchSandboxMessage(frameWindow, { type: 'sandbox:ready', instanceId })
    expect(postMessageSpy).toHaveBeenCalledTimes(1)

    const [sentPayload, targetOrigin] = postMessageSpy.mock.calls[0]
    expect(targetOrigin).toBe('*')
    expect(sentPayload).toMatchObject({
      type: 'sandbox:render',
      instanceId,
      js: 'console.log("ok")',
      jsModule: false,
      inheritTheme: true,
    })

    const expectedApiBase = `${window.location.origin}/api`
    expect((sentPayload as { html: string }).html).toContain(
      `${expectedApiBase}/public/posts/hello/files/1/render`,
    )
    expect((sentPayload as { html: string }).html).toContain(
      `${expectedApiBase}/public/posts/hello/files/3/render`,
    )
    expect((sentPayload as { css: string }).css).toContain(
      `${expectedApiBase}/admin/files/2/preview`,
    )
    expect((sentPayload as { themeTokens: Record<string, string> }).themeTokens).toMatchObject({
      '--color-accent': '#c56473',
      '--font-prose': '"Inter Variable", sans-serif',
    })
  })

  it('支持动态高度同步、上限裁剪及固定高度锁定', () => {
    const { container, rerender } = render(
      <CodeEmbedFrame payload={buildPayload({ height: null })} title="自动高度" />,
    )

    const iframe = container.querySelector('iframe') as HTMLIFrameElement
    const frameWindow = iframe.contentWindow as Window
    const instanceId = getInstanceId(iframe)

    dispatchSandboxMessage(frameWindow, {
      type: 'sandbox:resize',
      instanceId,
      height: 520,
    })
    expect(iframe.style.height).toBe('520px')

    dispatchSandboxMessage(frameWindow, {
      type: 'sandbox:resize',
      instanceId,
      height: 99999,
    })
    expect(iframe.style.height).toBe('10000px')

    rerender(
      <CodeEmbedFrame payload={buildPayload({ height: 340 })} title="固定高度" />,
    )
    const lockedIframe = container.querySelector('iframe') as HTMLIFrameElement
    expect(lockedIframe.style.height).toBe('340px')
  })

  it('能够捕获沙箱运行时错误并回传给 onRuntimeError', () => {
    const onRuntimeError = vi.fn()
    const { container } = render(
      <CodeEmbedFrame
        onRuntimeError={onRuntimeError}
        payload={buildPayload()}
        title="异常示例"
      />,
    )

    expect(onRuntimeError).toHaveBeenCalledWith(null)
    onRuntimeError.mockClear()

    const iframe = container.querySelector('iframe') as HTMLIFrameElement
    const instanceId = getInstanceId(iframe)

    dispatchSandboxMessage(iframe.contentWindow, {
      type: 'sandbox:error',
      instanceId,
      message: 'ReferenceError: foo is not defined',
      line: 7,
      column: 3,
    })

    expect(onRuntimeError).toHaveBeenCalledWith({
      message: 'ReferenceError: foo is not defined',
      line: 7,
      column: 3,
    })
    expect(screen.getByRole('alert').textContent).toContain(
      'ReferenceError: foo is not defined',
    )
    expect(screen.getByRole('alert').textContent).toContain('第 7 行')
  })

  it('点击重置、变更 reloadToken 或代码内容时重建 iframe 并更换 instanceId', () => {
    const { container, rerender } = render(
      <CodeEmbedFrame
        payload={buildPayload()}
        reloadToken={0}
        title="重置测试"
      />,
    )

    const initialIframe = container.querySelector('iframe') as HTMLIFrameElement
    const firstId = getInstanceId(initialIframe)

    fireEvent.click(screen.getByRole('button', { name: '重置运行' }))
    const afterResetIframe = container.querySelector('iframe') as HTMLIFrameElement
    const secondId = getInstanceId(afterResetIframe)
    expect(afterResetIframe).not.toBe(initialIframe)
    expect(secondId).not.toBe(firstId)

    rerender(
      <CodeEmbedFrame
        payload={buildPayload()}
        reloadToken={1}
        title="重置测试"
      />,
    )
    const afterTokenIframe = container.querySelector('iframe') as HTMLIFrameElement
    const thirdId = getInstanceId(afterTokenIframe)
    expect(thirdId).not.toBe(secondId)

    rerender(
      <CodeEmbedFrame
        payload={buildPayload({ html: '<p>updated</p>' })}
        reloadToken={1}
        title="重置测试"
      />,
    )
    const afterPayloadIframe = container.querySelector('iframe') as HTMLIFrameElement
    const fourthId = getInstanceId(afterPayloadIframe)
    expect(fourthId).not.toBe(thirdId)
  })

  it('卡片模式支持源码视图切换、复制和全屏弹窗 Esc 关闭', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const payload = buildPayload({
      html: '<button>点我</button>',
      css: 'button { color: red; }',
      js: 'export const x = 1',
      js_module: true,
      external_styles: ['https://cdn.example.com/lib.css'],
    })

    render(<CodeEmbedFrame payload={payload} title="交互卡片" />)

    fireEvent.click(screen.getByRole('button', { name: '源码' }))
    expect(screen.getByRole('tab', { name: 'HTML' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'CSS' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'JS (ESM)' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: '外部 CDN' })).toBeTruthy()
    expect(screen.getByText('<button>点我</button>')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'CSS' }))
    expect(screen.getByText('button { color: red; }')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '复制' }))
    expect(writeText).toHaveBeenCalledWith('button { color: red; }')

    fireEvent.click(screen.getByRole('button', { name: '效果' }))
    fireEvent.click(screen.getByRole('button', { name: '全屏查看' }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeTruthy()
    const modalIframe = dialog.querySelector('iframe')
    expect(modalIframe).not.toBeNull()
    expect(modalIframe?.getAttribute('sandbox')).not.toContain('allow-same-origin')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('document 与 preview 模式纯净展示且不带悬浮或卡片工具条', () => {
    const { container, rerender } = render(
      <CodeEmbedFrame
        chrome="card"
        payload={buildPayload()}
        title="原生文章"
        variant="document"
      />,
    )

    expect(container.querySelector('iframe')).not.toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('.code-embed__header')).toBeNull()

    rerender(
      <CodeEmbedFrame
        chrome="card"
        payload={buildPayload()}
        title="后台预览"
        variant="preview"
      />,
    )
    expect(container.querySelector('iframe')).not.toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelector('.code-embed__header')).toBeNull()
  })

  it('embedTypes 工厂函数可生成不冲突的默认组件键与配置', () => {
    const first = createEmptyEmbedBlock([])
    expect(first.key).toBe('demo-1')
    expect(first.title).toBe('交互组件 1')
    expect(first.chrome).toBe('card')
    expect(first.inherit_theme).toBe(true)
    expect(first.js_module).toBe(false)
    expect(first.height).toBeNull()
    expect(EMBED_KEY_PATTERN.test(first.key)).toBe(true)

    const next = createEmptyEmbedBlock(['demo-1', 'demo-2'])
    expect(next.key).toBe('demo-3')
    expect(next.title).toBe('交互组件 3')
  })
})
