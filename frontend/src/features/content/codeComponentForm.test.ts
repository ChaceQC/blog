import { describe, expect, it } from 'vitest'

import {
  codeComponentToEmbedBlock,
  codeComponentToForm,
  createEmptyCodeComponentForm,
  embedBlockToCodeComponentForm,
  formatCodeComponentSaveError,
  MAX_CODE_COMPONENT_TOTAL_LENGTH,
  normalizeCodeComponentForm,
  validateCodeComponentForm,
} from './codeComponentForm.ts'

import type {
  AdminCodeComponentItem,
  CodeComponentFormPayload,
  PostEmbedBlock,
} from './types.ts'

function makeItem(
  overrides: Partial<AdminCodeComponentItem> = {},
): AdminCodeComponentItem {
  return {
    id: 1,
    key: 'shared-1',
    title: '共享演示组件',
    description: '用于多篇文章复用的演示组件',
    category: '图表',
    chrome: 'card',
    html: '<div class="demo">hello</div>',
    css: '.demo { color: var(--color-accent); }',
    js: 'console.log("ok")',
    js_module: false,
    external_styles: ['https://cdn.example.com/a.css'],
    external_scripts: ['https://cdn.example.com/a.js'],
    height: 320,
    inherit_theme: true,
    author_id: 1,
    usage_count: 2,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    ...overrides,
  }
}

function makeForm(
  overrides: Partial<CodeComponentFormPayload> = {},
): CodeComponentFormPayload {
  return {
    ...createEmptyCodeComponentForm([]),
    ...overrides,
  }
}

function makeEmbedBlock(
  overrides: Partial<PostEmbedBlock> = {},
): PostEmbedBlock {
  return {
    key: 'chart-demo',
    title: '折线图演示',
    chrome: 'card',
    html: '<canvas id="c"></canvas>',
    css: 'canvas { width: 100%; }',
    js: 'console.log("chart")',
    js_module: true,
    external_styles: ['  https://cdn.example.com/chart.css  ', ''],
    external_scripts: ['https://cdn.example.com/chart.js', '   '],
    height: 400,
    inherit_theme: true,
    ...overrides,
  }
}

describe('codeComponentForm helpers', () => {
  it('createEmptyCodeComponentForm 生成不冲突的 shared-N 标识与空代码默认值', () => {
    const first = createEmptyCodeComponentForm([])
    expect(first.key).toBe('shared-1')
    expect(first.title).toBe('共享组件 1')
    expect(first.html).toBe('')
    expect(first.css).toBe('')
    expect(first.js).toBe('')
    expect(first.chrome).toBe('card')
    expect(first.inherit_theme).toBe(true)

    const next = createEmptyCodeComponentForm([
      makeItem({ id: 1, key: 'shared-1' }),
      makeItem({ id: 2, key: 'SHARED-2' }),
      makeItem({ id: 3, key: 'other-widget' }),
    ])
    expect(next.key).toBe('shared-3')
    expect(next.title).toBe('共享组件 3')
  })

  it('codeComponentToForm 正确还原表单并深拷贝外部资源数组', () => {
    const source = makeItem({ description: null, category: null })
    const form = codeComponentToForm(source)

    expect(form.description).toBe('')
    expect(form.category).toBe('')
    form.external_styles.push('https://cdn.example.com/extra.css')
    form.external_scripts.push('https://cdn.example.com/extra.js')

    expect(source.external_styles).toEqual(['https://cdn.example.com/a.css'])
    expect(source.external_scripts).toEqual(['https://cdn.example.com/a.js'])
  })

  it('normalizeCodeComponentForm 去除首尾空白、过滤空行外链并将空白说明/分类转为 null', () => {
    const normalized = normalizeCodeComponentForm(
      makeForm({
        key: '  demo-card  ',
        title: '  卡片组件  ',
        description: '   ',
        category: '\t ',
        external_styles: [
          ' https://cdn.example.com/s.css ',
          '',
          '   ',
          'https://cdn.example.com/s.css',
        ],
        external_scripts: ['', ' https://cdn.example.com/s.js '],
        height: 360.4,
      }),
    )

    expect(normalized.key).toBe('demo-card')
    expect(normalized.title).toBe('卡片组件')
    expect(normalized.description).toBeNull()
    expect(normalized.category).toBeNull()
    expect(normalized.external_styles).toEqual(['https://cdn.example.com/s.css'])
    expect(normalized.external_scripts).toEqual(['https://cdn.example.com/s.js'])
    expect(normalized.height).toBe(360)

    const withMeta = normalizeCodeComponentForm(
      makeForm({
        description: '  说明文本  ',
        category: '  动画  ',
      }),
    )
    expect(withMeta.description).toBe('说明文本')
    expect(withMeta.category).toBe('动画')
  })

  it('validateCodeComponentForm 校验标题、标识格式、重名、高度、外链与总代码长度', () => {
    expect(validateCodeComponentForm(makeForm({ title: '   ' }))).toContain(
      '标题',
    )
    expect(validateCodeComponentForm(makeForm({ key: 'Bad_Key!' }))).toContain(
      '标识不合法',
    )
    expect(
      validateCodeComponentForm(makeForm({ key: 'chart-1' }), [
        'other',
        'chart-1',
      ]),
    ).toContain('已存在')

    expect(validateCodeComponentForm(makeForm({ height: 79 }))).toContain(
      '80–4000px',
    )
    expect(validateCodeComponentForm(makeForm({ height: 4001 }))).toContain(
      '80–4000px',
    )
    expect(validateCodeComponentForm(makeForm({ height: 80 }))).toBeNull()
    expect(validateCodeComponentForm(makeForm({ height: 4000 }))).toBeNull()

    expect(
      validateCodeComponentForm(
        makeForm({ external_styles: ['http://cdn.example.com/a.css'] }),
      ),
    ).toContain('https://')
    expect(
      validateCodeComponentForm(
        makeForm({ external_scripts: ['javascript:alert(1)'] }),
      ),
    ).toContain('https://')

    expect(
      validateCodeComponentForm(
        makeForm({ description: 'a'.repeat(256) }),
      ),
    ).toContain('255')
    expect(
      validateCodeComponentForm(
        makeForm({ category: 'c'.repeat(65) }),
      ),
    ).toContain('64')

    const tooLongHtml = 'a'.repeat(MAX_CODE_COMPONENT_TOTAL_LENGTH - 10)
    expect(
      validateCodeComponentForm(
        makeForm({ html: tooLongHtml, css: 'b'.repeat(11) }),
      ),
    ).toContain('100000')
    expect(
      validateCodeComponentForm(
        makeForm({ html: tooLongHtml, css: 'b'.repeat(10) }),
      ),
    ).toBeNull()
  })

  it('embedBlockToCodeComponentForm 正确转换文章组件并深拷贝外链', () => {
    const source = makeEmbedBlock({
      key: '  chart-demo  ',
      title: '  折线图演示  ',
    })
    const converted = embedBlockToCodeComponentForm(source)

    expect(converted.key).toBe('chart-demo')
    expect(converted.title).toBe('折线图演示')
    expect(converted.description).toBeNull()
    expect(converted.category).toBeNull()
    expect(converted.js_module).toBe(true)
    expect(converted.external_styles).toEqual([
      'https://cdn.example.com/chart.css',
    ])
    expect(converted.external_scripts).toEqual([
      'https://cdn.example.com/chart.js',
    ])

    converted.external_styles.push('https://cdn.example.com/another.css')
    expect(source.external_styles).toEqual([
      '  https://cdn.example.com/chart.css  ',
      '',
    ])
  })

  it('codeComponentToEmbedBlock 在无冲突时保留原标识，冲突时生成唯一标识', () => {
    const item = makeItem({ key: 'wave-bg' })
    const direct = codeComponentToEmbedBlock(item, ['other-1'])
    expect(direct.key).toBe('wave-bg')

    const renamed = codeComponentToEmbedBlock(item, ['wave-bg'])
    expect(renamed.key).toBe('wave-bg-copy')
  })

  it('formatCodeComponentSaveError 翻译常见后端错误提示', () => {
    expect(
      formatCodeComponentSaveError(
        new Error('code component key already exists'),
      ),
    ).toBe('保存失败：组件标识已被其他共享组件占用')
    expect(
      formatCodeComponentSaveError(new Error('code component not found')),
    ).toBe('保存失败：共享组件不存在或已被删除')
    expect(formatCodeComponentSaveError('unknown')).toBe('保存失败')
  })
})
