import { EMBED_KEY_PATTERN } from './embedTypes.ts'
import type {
  AdminPostItem,
  PostCodePayload,
  PostContentMode,
  PostEmbedBlock,
  PostFormPayload,
  PostPreviewPayload,
  PostRawDocument,
  PostWritePayload,
} from './types.ts'
import {
  apiTimestampFromChinaDateTimeInput,
  localDateTimeInputFromApi,
} from '../../utils/datetime.ts'
import { nullableText } from '../../utils/formText.ts'

export const MAX_POST_EMBEDS = 20
export const MAX_EXTERNAL_RESOURCES = 12
export const MIN_EMBED_HEIGHT = 80
export const MAX_EMBED_HEIGHT = 4000

export const emptyPostForm: PostFormPayload = {
  title: '',
  slug: '',
  summary: '',
  content_mode: 'markdown',
  content_md: '',
  embeds: [],
  raw_doc: null,
  status: 'draft',
  visibility: 'public',
  cover_file_id: null,
  seo_title: '',
  seo_description: '',
  seo_keywords: '',
  category_names: [],
  tag_names: [],
  published_at: null,
}

export const slugPattern = /^[a-z0-9][a-z0-9_-]*$/

export function createEmptyPostForm(posts: AdminPostItem[]): PostFormPayload {
  return {
    ...emptyPostForm,
    embeds: [],
    raw_doc: null,
    category_names: [],
    tag_names: [],
    slug: nextPostSlug(posts),
  }
}

export function postToForm(post: AdminPostItem): PostFormPayload {
  return {
    title: post.title,
    slug: post.slug,
    summary: post.summary ?? '',
    content_mode: post.content_mode ?? 'markdown',
    content_md: post.content_md ?? '',
    embeds: (post.embeds ?? []).map(cloneEmbedBlock),
    raw_doc: post.raw_doc ? cloneCodePayload(post.raw_doc) : null,
    status: post.status,
    visibility: post.visibility,
    cover_file_id: post.cover_file_id,
    seo_title: post.seo_title ?? '',
    seo_description: post.seo_description ?? '',
    seo_keywords: post.seo_keywords ?? '',
    category_names: [...(post.category_names ?? [])],
    tag_names: [...(post.tag_names ?? [])],
    published_at: toLocalDateTimeInput(post.published_at),
  }
}

export function postToPreviewInput(post: AdminPostItem): PostPreviewPayload {
  return {
    slug: post.slug,
    content_mode: post.content_mode ?? 'markdown',
    content_md: post.content_md ?? '',
    embeds: (post.embeds ?? []).map(cloneEmbedBlock),
    raw_doc: post.raw_doc ? cloneCodePayload(post.raw_doc) : null,
  }
}

export function formToPreviewInput(
  form: Pick<
    PostFormPayload,
    'slug' | 'content_mode' | 'content_md' | 'embeds' | 'raw_doc'
  >,
): PostPreviewPayload {
  return {
    slug: form.slug.trim(),
    content_mode: form.content_mode,
    content_md: form.content_md,
    embeds: form.embeds.map(normalizeEmbedBlock),
    raw_doc: normalizeRawDocument(form.content_mode, form.raw_doc),
  }
}

export function isValidExternalUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed || /\s/.test(trimmed) || !trimmed.startsWith('https://')) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' && parsed.hostname.length > 0
  } catch {
    return false
  }
}

export function normalizeExternalUrls(urls: string[]): string[] {
  const seen = new Set<string>()
  const normalized: string[] = []
  for (const item of urls) {
    const trimmed = item.trim()
    if (!trimmed || seen.has(trimmed)) {
      continue
    }
    seen.add(trimmed)
    normalized.push(trimmed)
  }
  return normalized
}

export function isCodePayloadEmpty(payload: PostCodePayload | null): boolean {
  if (!payload) {
    return true
  }
  return (
    payload.html.trim().length === 0 &&
    payload.css.trim().length === 0 &&
    payload.js.trim().length === 0 &&
    normalizeExternalUrls(payload.external_styles).length === 0 &&
    normalizeExternalUrls(payload.external_scripts).length === 0
  )
}

export function normalizeCodePayload(payload: PostCodePayload): PostCodePayload {
  return {
    html: payload.html,
    css: payload.css,
    js: payload.js,
    js_module: Boolean(payload.js_module),
    external_styles: normalizeExternalUrls(payload.external_styles),
    external_scripts: normalizeExternalUrls(payload.external_scripts),
    height:
      payload.height === null ? null : Math.round(Number(payload.height)),
    inherit_theme: Boolean(payload.inherit_theme),
  }
}

export function normalizeEmbedBlock(block: PostEmbedBlock): PostEmbedBlock {
  return {
    ...normalizeCodePayload(block),
    key: block.key.trim(),
    title: block.title.trim(),
    chrome: block.chrome,
  }
}

export function validatePostForm(form: PostFormPayload): string | null {
  if (!form.title.trim()) {
    return '请先填写文章标题'
  }
  if (!slugPattern.test(form.slug.trim())) {
    return 'Slug 仅支持小写字母、数字、短横线与下划线，且须以字母或数字开头'
  }
  return validatePostContent(form)
}

export function validatePostPreview(form: PostFormPayload): string | null {
  if (!slugPattern.test(form.slug.trim())) {
    return '请先填写合法的 Slug'
  }
  return validatePostContent(form)
}

export function normalizePostForm(form: PostFormPayload): PostWritePayload {
  const { cover_file_id: coverFileId, ...formWithoutCover } = form
  const payload: PostWritePayload = {
    ...formWithoutCover,
    summary: nullableText(form.summary),
    embeds: form.embeds.map(normalizeEmbedBlock),
    raw_doc: normalizeRawDocument(form.content_mode, form.raw_doc),
    seo_title: nullableText(form.seo_title),
    seo_description: nullableText(form.seo_description),
    seo_keywords: nullableText(form.seo_keywords),
    category_names: normalizeLabels(form.category_names),
    tag_names: normalizeLabels(form.tag_names),
    published_at: normalizePublishedAt(form.published_at),
  }
  if (coverFileId !== null) {
    payload.cover_file_id = coverFileId
  }
  return payload
}

export function formatPostSaveError(error: unknown): string {
  if (!(error instanceof Error)) {
    return '保存失败'
  }
  if (error.message === 'file not found') {
    return '保存失败：封面 ID 或正文图片引用的文件不存在'
  }
  if (error.message === 'post slug already exists') {
    return '保存失败：Slug 已被其他文章使用'
  }
  if (error.message.startsWith('invalid encrypted request payload')) {
    return '保存失败：文章表单内容不完整'
  }
  return error.message || '保存失败'
}

export function labelsToInput(labels: string[]): string {
  return labels.join('，')
}

export function inputToLabels(value: string): string[] {
  return normalizeLabels(value.split(/[,，、\n]/))
}

function validatePostContent(form: PostFormPayload): string | null {
  if (form.content_mode === 'html') {
    if (!form.raw_doc || form.raw_doc.html.trim().length === 0) {
      return '原生 HTML 模式下请填写 HTML 代码内容'
    }
    return validateCodePayload(form.raw_doc, '原生页面')
  }

  if (form.content_md.trim().length === 0) {
    return '请填写 Markdown 正文内容'
  }
  if (form.embeds.length > MAX_POST_EMBEDS) {
    return `单篇文章最多支持 ${MAX_POST_EMBEDS} 个代码组件`
  }

  const seenKeys = new Set<string>()
  for (const embed of form.embeds) {
    const key = embed.key.trim()
    if (!EMBED_KEY_PATTERN.test(key)) {
      return `代码组件标识「${key || '未命名'}」不合法，须以小写字母或数字开头`
    }
    if (seenKeys.has(key)) {
      return `代码组件标识「${key}」重复，请修改为唯一标识`
    }
    seenKeys.add(key)
    if (embed.title.trim().length === 0) {
      return `代码组件「${key}」的标题不能为空`
    }
    const payloadError = validateCodePayload(embed, `代码组件「${key}」`)
    if (payloadError) {
      return payloadError
    }
  }

  return null
}

function validateCodePayload(
  payload: PostCodePayload,
  label: string,
): string | null {
  if (
    payload.height !== null &&
    (!Number.isFinite(payload.height) ||
      payload.height < MIN_EMBED_HEIGHT ||
      payload.height > MAX_EMBED_HEIGHT)
  ) {
    return `${label}的固定高度须在 ${MIN_EMBED_HEIGHT}–${MAX_EMBED_HEIGHT}px 之间`
  }
  const styles = normalizeExternalUrls(payload.external_styles)
  const scripts = normalizeExternalUrls(payload.external_scripts)
  if (styles.length > MAX_EXTERNAL_RESOURCES) {
    return `${label}最多支持 ${MAX_EXTERNAL_RESOURCES} 个外部样式链接`
  }
  if (scripts.length > MAX_EXTERNAL_RESOURCES) {
    return `${label}最多支持 ${MAX_EXTERNAL_RESOURCES} 个外部脚本链接`
  }
  for (const url of styles) {
    if (!isValidExternalUrl(url)) {
      return `${label}包含无效的外部样式链接（须以 https:// 开头）`
    }
  }
  for (const url of scripts) {
    if (!isValidExternalUrl(url)) {
      return `${label}包含无效的外部脚本链接（须以 https:// 开头）`
    }
  }
  return null
}

function normalizeRawDocument(
  mode: PostContentMode,
  rawDoc: PostRawDocument | null,
): PostRawDocument | null {
  if (!rawDoc) {
    return null
  }
  const normalized = normalizeCodePayload(rawDoc)
  if (mode === 'markdown' && isCodePayloadEmpty(normalized)) {
    return null
  }
  return normalized
}

function cloneCodePayload(payload: PostCodePayload): PostCodePayload {
  return {
    html: payload.html ?? '',
    css: payload.css ?? '',
    js: payload.js ?? '',
    js_module: Boolean(payload.js_module),
    external_styles: [...(payload.external_styles ?? [])],
    external_scripts: [...(payload.external_scripts ?? [])],
    height: payload.height ?? null,
    inherit_theme: payload.inherit_theme ?? true,
  }
}

function cloneEmbedBlock(block: PostEmbedBlock): PostEmbedBlock {
  return {
    ...cloneCodePayload(block),
    key: block.key,
    title: block.title,
    chrome: block.chrome ?? 'card',
  }
}

function normalizeLabels(labels: string[]): string[] {
  const seen = new Set<string>()
  const normalized: string[] = []
  for (const label of labels) {
    const value = label.trim()
    const key = value.toLocaleLowerCase()
    if (!value || seen.has(key)) {
      continue
    }
    seen.add(key)
    normalized.push(value.slice(0, 64))
  }
  return normalized
}

function normalizePublishedAt(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed) {
    return null
  }
  return apiTimestampFromChinaDateTimeInput(trimmed)
}

function toLocalDateTimeInput(value: string | null): string | null {
  return localDateTimeInputFromApi(value)
}

function nextPostSlug(posts: AdminPostItem[]): string {
  const usedSlugs = new Set(posts.map((post) => post.slug))
  let index = posts.length + 1
  let slug = `post-${index}`
  while (usedSlugs.has(slug)) {
    index += 1
    slug = `post-${index}`
  }
  return slug
}
