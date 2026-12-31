import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createEmptyCodePayload,
  type PostEmbedBlock,
} from '../features/content/embedTypes.ts'
import { MathHtml } from './MathHtml.tsx'

function makeEmbed(overrides: Partial<PostEmbedBlock> = {}): PostEmbedBlock {
  return {
    ...createEmptyCodePayload(),
    key: 'demo-1',
    title: '正弦波演示',
    chrome: 'card',
    html: '<canvas id="wave"></canvas>',
    ...overrides,
  }
}

describe('MathHtml', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('通过 Portal 在 .post-embed-slot 槽位渲染对应代码组件', () => {
    const embeds: PostEmbedBlock[] = [
      makeEmbed({ key: 'demo-1', title: '正弦波演示', chrome: 'card' }),
      makeEmbed({ key: 'bare-box', title: '纯净块', chrome: 'bare' }),
    ]

    const html = `
      <h2>交互章节</h2>
      <p>下面嵌入两个组件：</p>
      <div class="post-embed-slot" data-embed-key="demo-1">占位文本</div>
      <div class="post-embed-slot" data-embed-key="bare-box"></div>
    `

    const onHeadingsReady = vi.fn()
    const { container } = render(
      <MathHtml
        className="post-prose"
        embeds={embeds}
        enhanceCodeBlocks
        html={html}
        onHeadingsReady={onHeadingsReady}
      />,
    )

    expect(onHeadingsReady).toHaveBeenCalledWith([
      { id: '交互章节', text: '交互章节', level: 2 },
    ])

    const slots = container.querySelectorAll('.post-embed-slot')
    expect(slots).toHaveLength(2)

    expect(slots[0].textContent).toContain('正弦波演示')
    expect(slots[0].textContent).not.toContain('占位文本')
    const cardIframe = slots[0].querySelector('iframe')
    expect(cardIframe).not.toBeNull()
    expect(cardIframe?.getAttribute('sandbox')).toContain('allow-scripts')
    expect(cardIframe?.getAttribute('sandbox')).not.toContain('allow-same-origin')

    const bareIframe = slots[1].querySelector('iframe')
    expect(bareIframe).not.toBeNull()
    expect(slots[1].querySelector('.code-embed__header')).toBeNull()
  })

  it('当 embeds 中缺失对应 key 时在槽位渲染中文提示文案', () => {
    const html = '<div class="post-embed-slot" data-embed-key="missing-demo"></div>'

    render(
      <MathHtml
        className="post-prose"
        embeds={[makeEmbed({ key: 'demo-1' })]}
        html={html}
      />,
    )

    expect(screen.getByRole('status').textContent).toBe(
      '未找到代码组件：missing-demo',
    )
  })

  it('切换文章 html 时清理旧槽位并挂载新槽位', () => {
    const firstHtml = '<div class="post-embed-slot" data-embed-key="demo-1"></div>'
    const secondHtml = '<div class="post-embed-slot" data-embed-key="demo-2"></div>'

    const { container, rerender } = render(
      <MathHtml
        className="post-prose"
        embeds={[
          makeEmbed({ key: 'demo-1', title: '组件一' }),
          makeEmbed({ key: 'demo-2', title: '组件二' }),
        ]}
        html={firstHtml}
      />,
    )

    expect(container.textContent).toContain('组件一')
    expect(container.textContent).not.toContain('组件二')

    rerender(
      <MathHtml
        className="post-prose"
        embeds={[
          makeEmbed({ key: 'demo-1', title: '组件一' }),
          makeEmbed({ key: 'demo-2', title: '组件二' }),
        ]}
        html={secondHtml}
      />,
    )

    expect(container.textContent).toContain('组件二')
    expect(container.textContent).not.toContain('组件一')
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
  })
})
