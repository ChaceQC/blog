import { describe, expect, it } from 'vitest'

import {
  createEmptyPostForm,
  formToPreviewInput,
  isCodePayloadEmpty,
  isValidExternalUrl,
  normalizePostForm,
  postToForm,
  validatePostForm,
  validatePostPreview,
} from './postForm.ts'

import type { AdminPostItem, PostCodePayload, PostEmbedBlock, PostFormPayload } from './types.ts'

function makePayload(overrides: Partial<PostCodePayload> = {}): PostCodePayload {
  return {
    html: '',
    css: '',
    js: '',
    js_module: false,
    external_styles: [],
    external_scripts: [],
    height: null,
    inherit_theme: true,
    ...overrides,
  }
}

function makeEmbed(overrides: Partial<PostEmbedBlock> = {}): PostEmbedBlock {
  return {
    ...makePayload(),
    key: 'demo-1',
    title: '演示组件',
    chrome: 'card',
    ...overrides,
  }
}

function makePost(overrides: Partial<AdminPostItem> = {}): AdminPostItem {
  return {
    id: 1,
    title: '示例文章',
    slug: 'sample-post',
    summary: '摘要',
    content_mode: 'markdown',
    content_md: '正文内容\n\n::embed[demo-1]',
    content_html: '<p>正文内容</p>',
    embeds: [makeEmbed({ html: '<div>hello</div>' })],
    raw_doc: null,
    status: 'draft',
    visibility: 'public',
    cover_file_id: null,
    author_id: 1,
    word_count: 10,
    seo_title: null,
    seo_description: null,
    seo_keywords: null,
    category_names: ['技术'],
    tag_names: ['前端'],
    published_at: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

function makeForm(overrides: Partial<PostFormPayload> = {}): PostFormPayload {
  return {
    ...createEmptyPostForm([]),
    title: '测试文章',
    slug: 'test-post',
    content_md: '# 你好',
    ...overrides,
  }
}

describe('postForm helpers', () => {
  it('使用 markdown 模式与空组件列表作为新建文章默认值', () => {
    const form = createEmptyPostForm([])
    expect(form.content_mode).toBe('markdown')
    expect(form.embeds).toEqual([])
    expect(form.raw_doc).toBeNull()
    expect(form.slug).toBe('post-1')
  })

  it('postToForm 正确还原双模式字段并深拷贝数组', () => {
    const source = makePost({
      content_mode: 'html',
      raw_doc: makePayload({
        html: '<section>Raw</section>',
        external_styles: ['https://cdn.example.com/a.css'],
        external_scripts: ['https://cdn.example.com/a.js'],
      }),
    })
    const form = postToForm(source)

    expect(form.content_mode).toBe('html')
    expect(form.embeds).toHaveLength(1)
    expect(form.raw_doc?.html).toBe('<section>Raw</section>')

    form.embeds[0].external_styles.push('https://cdn.example.com/new.css')
    form.raw_doc?.external_scripts.push('https://cdn.example.com/new.js')
    expect(source.embeds[0].external_styles).toEqual([])
    expect(source.raw_doc?.external_scripts).toEqual([
      'https://cdn.example.com/a.js',
    ])
  })

  it('normalizePostForm 清洗外部链接空白与空行并在 markdown 空 raw_doc 时转为 null', () => {
    const form = makeForm({
      content_mode: 'markdown',
      embeds: [
        makeEmbed({
          key: '  chart-1 ',
          title: '  图表演示  ',
          external_styles: [
            '  https://cdn.example.com/style.css  ',
            '',
            '   ',
            'https://cdn.example.com/style.css',
          ],
          external_scripts: [
            '\t',
            ' https://cdn.example.com/app.js ',
            '',
          ],
        }),
      ],
      raw_doc: makePayload({
        html: '   ',
        css: '\n',
        js: '',
        external_styles: ['   ', ''],
        external_scripts: [''],
      }),
    })

    const normalized = normalizePostForm(form)
    expect(normalized.raw_doc).toBeNull()
    expect(normalized.embeds[0].key).toBe('chart-1')
    expect(normalized.embeds[0].title).toBe('图表演示')
    expect(normalized.embeds[0].external_styles).toEqual([
      'https://cdn.example.com/style.css',
    ])
    expect(normalized.embeds[0].external_scripts).toEqual([
      'https://cdn.example.com/app.js',
    ])
  })

  it('normalizePostForm 在 markdown 模式下保留非空 raw_doc 草稿并清洗外链', () => {
    const form = makeForm({
      content_mode: 'markdown',
      raw_doc: makePayload({
        html: '<main>草稿</main>',
        external_scripts: [' https://cdn.example.com/lib.js ', '  '],
      }),
    })

    const normalized = normalizePostForm(form)
    expect(normalized.raw_doc).not.toBeNull()
    expect(normalized.raw_doc?.html).toBe('<main>草稿</main>')
    expect(normalized.raw_doc?.external_scripts).toEqual([
      'https://cdn.example.com/lib.js',
    ])
  })

  it('校验 markdown 模式下正文与代码组件规则', () => {
    expect(
      validatePostForm(
        makeForm({
          content_md: '   ',
        }),
      ),
    ).toContain('Markdown')

    expect(
      validatePostForm(
        makeForm({
          embeds: [makeEmbed({ key: 'BadKey!' })],
        }),
      ),
    ).toContain('不合法')

    expect(
      validatePostForm(
        makeForm({
          embeds: [makeEmbed({ key: 'dup-1' }), makeEmbed({ key: 'dup-1' })],
        }),
      ),
    ).toContain('重复')

    expect(
      validatePostForm(
        makeForm({
          embeds: [makeEmbed({ title: '   ' })],
        }),
      ),
    ).toContain('标题不能为空')

    expect(
      validatePostForm(
        makeForm({
          embeds: [
            makeEmbed({
              external_scripts: ['http://insecure.example.com/a.js'],
            }),
          ],
        }),
      ),
    ).toContain('https://')

    expect(
      validatePostForm(
        makeForm({
          embeds: [
            makeEmbed({
              external_styles: ['   ', 'https://cdn.example.com/ok.css'],
              height: 420,
            }),
          ],
        }),
      ),
    ).toBeNull()
  })

  it('校验原生 HTML 模式规则并允许 markdown 正文留空', () => {
    expect(
      validatePostForm(
        makeForm({
          content_mode: 'html',
          content_md: '',
          raw_doc: null,
        }),
      ),
    ).toContain('HTML')

    expect(
      validatePostForm(
        makeForm({
          content_mode: 'html',
          content_md: '',
          raw_doc: makePayload({ html: '   ' }),
        }),
      ),
    ).toContain('HTML')

    expect(
      validatePostForm(
        makeForm({
          content_mode: 'html',
          content_md: '',
          raw_doc: makePayload({
            html: '<div>ok</div>',
            external_styles: ['javascript:alert(1)'],
          }),
        }),
      ),
    ).toContain('https://')

    expect(
      validatePostForm(
        makeForm({
          content_mode: 'html',
          content_md: '',
          raw_doc: makePayload({
            html: '<div>ok</div>',
            height: 40,
          }),
        }),
      ),
    ).toContain('80–4000px')

    const validHtmlForm = makeForm({
      content_mode: 'html',
      content_md: '',
      raw_doc: makePayload({
        html: '<div>ok</div>',
        external_scripts: ['  https://cdn.example.com/demo.js  ', ''],
        height: 600,
      }),
    })
    expect(validatePostForm(validHtmlForm)).toBeNull()
    expect(validatePostPreview({ ...validHtmlForm, title: '' })).toBeNull()
  })

  it('isValidExternalUrl 与 formToPreviewInput 行为符合预期', () => {
    expect(isValidExternalUrl('https://cdn.tailwindcss.com')).toBe(true)
    expect(isValidExternalUrl('http://cdn.tailwindcss.com')).toBe(false)
    expect(isValidExternalUrl('https://')).toBe(false)
    expect(isValidExternalUrl('https://cdn.example.com/has space.js')).toBe(
      false,
    )
    expect(isCodePayloadEmpty(makePayload())).toBe(true)
    expect(
      isCodePayloadEmpty(
        makePayload({ external_styles: ['https://cdn.example.com/a.css'] }),
      ),
    ).toBe(false)

    const preview = formToPreviewInput(
      makeForm({
        slug: ' my-post ',
        content_mode: 'markdown',
        raw_doc: makePayload(),
      }),
    )
    expect(preview.slug).toBe('my-post')
    expect(preview.raw_doc).toBeNull()
  })
})
