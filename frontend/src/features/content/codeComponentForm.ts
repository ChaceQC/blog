import { nullableText } from '../../utils/formText.ts'
import {
  createEmptyCodePayload,
  EMBED_KEY_PATTERN,
  resolveAvailableEmbedKey,
} from './embedTypes.ts'
import {
  isValidExternalUrl,
  MAX_EMBED_HEIGHT,
  MAX_EXTERNAL_RESOURCES,
  MIN_EMBED_HEIGHT,
  normalizeCodePayload,
  normalizeExternalUrls,
} from './postForm.ts'

import type {
  AdminCodeComponentItem,
  CodeComponentFormPayload,
  PostEmbedBlock,
  PostEmbedChrome,
} from './types.ts'

export const MAX_CODE_COMPONENT_TOTAL_LENGTH = 100_000
export const MAX_CODE_COMPONENT_TITLE_LENGTH = 120
export const MAX_CODE_COMPONENT_CATEGORY_LENGTH = 64
export const MAX_CODE_COMPONENT_DESCRIPTION_LENGTH = 255

export const CODE_COMPONENT_CATEGORY_SUGGESTIONS = [
  '动画',
  '图表',
  '工具',
  '排版',
] as const

export const EMBED_CHROME_OPTIONS: Array<{
  value: PostEmbedChrome
  label: string
  hint: string
}> = [
  {
    value: 'card',
    label: '带卡片工具栏',
    hint: '显示标题与效果/源码/重置/全屏按钮',
  },
  {
    value: 'bare',
    label: '无边框纯嵌入',
    hint: '无额外外壳，直接融入正文排版',
  },
]

export function createEmptyCodeComponentForm(
  existing: AdminCodeComponentItem[],
): CodeComponentFormPayload {
  const occupied = new Set(
    existing.map((item) => item.key.trim().toLowerCase()),
  )
  let index = 1
  while (occupied.has(`shared-${index}`)) {
    index += 1
  }

  return {
    ...createEmptyCodePayload(),
    key: `shared-${index}`,
    title: `共享组件 ${index}`,
    description: '',
    category: '',
    chrome: 'card',
  }
}

export function codeComponentToForm(
  item: AdminCodeComponentItem,
): CodeComponentFormPayload {
  return {
    key: item.key,
    title: item.title,
    description: item.description ?? '',
    category: item.category ?? '',
    chrome: item.chrome ?? 'card',
    html: item.html ?? '',
    css: item.css ?? '',
    js: item.js ?? '',
    js_module: Boolean(item.js_module),
    external_styles: [...(item.external_styles ?? [])],
    external_scripts: [...(item.external_scripts ?? [])],
    height: item.height ?? null,
    inherit_theme: item.inherit_theme ?? true,
  }
}

export function embedBlockToCodeComponentForm(
  block: PostEmbedBlock,
): CodeComponentFormPayload {
  return {
    ...normalizeCodePayload(block),
    key: block.key.trim(),
    title: block.title.trim(),
    description: null,
    category: null,
    chrome: block.chrome ?? 'card',
  }
}

export function codeComponentToEmbedBlock(
  item: AdminCodeComponentItem,
  existingKeys: string[],
): PostEmbedBlock {
  return {
    key: resolveAvailableEmbedKey(item.key, existingKeys),
    title: item.title,
    chrome: item.chrome ?? 'card',
    html: item.html ?? '',
    css: item.css ?? '',
    js: item.js ?? '',
    js_module: Boolean(item.js_module),
    external_styles: [...(item.external_styles ?? [])],
    external_scripts: [...(item.external_scripts ?? [])],
    height: item.height ?? null,
    inherit_theme: item.inherit_theme ?? true,
  }
}

export function normalizeCodeComponentForm(
  form: CodeComponentFormPayload,
): CodeComponentFormPayload {
  return {
    ...normalizeCodePayload(form),
    key: form.key.trim(),
    title: form.title.trim(),
    description: nullableText(form.description),
    category: nullableText(form.category),
    chrome: form.chrome,
  }
}

export function validateCodeComponentForm(
  form: CodeComponentFormPayload,
  existingKeys?: string[],
): string | null {
  const title = form.title.trim()
  if (!title) {
    return '请先填写组件标题'
  }
  if (title.length > MAX_CODE_COMPONENT_TITLE_LENGTH) {
    return `组件标题不能超过 ${MAX_CODE_COMPONENT_TITLE_LENGTH} 个字符`
  }

  const key = form.key.trim()
  if (!EMBED_KEY_PATTERN.test(key)) {
    return '组件标识不合法，须以小写字母或数字开头，仅支持 a-z、0-9、-、_（最多 48 位）'
  }
  if (existingKeys) {
    const occupied = new Set(
      existingKeys.map((item) => item.trim().toLowerCase()),
    )
    if (occupied.has(key.toLowerCase())) {
      return `组件标识「${key}」已存在，请更换其他标识`
    }
  }

  const category = form.category?.trim() ?? ''
  if (category.length > MAX_CODE_COMPONENT_CATEGORY_LENGTH) {
    return `组件分类不能超过 ${MAX_CODE_COMPONENT_CATEGORY_LENGTH} 个字符`
  }

  const description = form.description?.trim() ?? ''
  if (description.length > MAX_CODE_COMPONENT_DESCRIPTION_LENGTH) {
    return `组件说明不能超过 ${MAX_CODE_COMPONENT_DESCRIPTION_LENGTH} 个字符`
  }

  if (
    form.height !== null &&
    (!Number.isFinite(form.height) ||
      form.height < MIN_EMBED_HEIGHT ||
      form.height > MAX_EMBED_HEIGHT)
  ) {
    return `固定高度须在 ${MIN_EMBED_HEIGHT}–${MAX_EMBED_HEIGHT}px 之间`
  }

  const styles = normalizeExternalUrls(form.external_styles)
  const scripts = normalizeExternalUrls(form.external_scripts)
  if (styles.length > MAX_EXTERNAL_RESOURCES) {
    return `最多支持 ${MAX_EXTERNAL_RESOURCES} 个外部样式链接`
  }
  if (scripts.length > MAX_EXTERNAL_RESOURCES) {
    return `最多支持 ${MAX_EXTERNAL_RESOURCES} 个外部脚本链接`
  }
  for (const url of styles) {
    if (!isValidExternalUrl(url)) {
      return '包含无效的外部样式链接（须以 https:// 开头）'
    }
  }
  for (const url of scripts) {
    if (!isValidExternalUrl(url)) {
      return '包含无效的外部脚本链接（须以 https:// 开头）'
    }
  }

  const totalLength = form.html.length + form.css.length + form.js.length
  if (totalLength > MAX_CODE_COMPONENT_TOTAL_LENGTH) {
    return `HTML、CSS 与 JS 代码总长度不能超过 ${MAX_CODE_COMPONENT_TOTAL_LENGTH} 个字符`
  }

  return null
}

export function formatCodeComponentSaveError(error: unknown): string {
  if (!(error instanceof Error)) {
    return '保存失败'
  }
  if (error.message === 'code component key already exists') {
    return '保存失败：组件标识已被其他共享组件占用'
  }
  if (error.message === 'code component not found') {
    return '保存失败：共享组件不存在或已被删除'
  }
  if (error.message.startsWith('invalid encrypted request payload')) {
    return '保存失败：组件表单内容不完整或格式有误'
  }
  return error.message || '保存失败'
}

export function codeComponentFormSignature(
  form: CodeComponentFormPayload,
): string {
  return JSON.stringify({
    ...form,
    description: nullableText(form.description),
    category: nullableText(form.category),
    external_styles: [...form.external_styles],
    external_scripts: [...form.external_scripts],
  })
}
