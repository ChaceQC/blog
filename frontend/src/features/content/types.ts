import type {
  PostCodePayload,
  PostContentMode,
  PostEmbedBlock,
  PostEmbedChrome,
  PostRawDocument,
} from './embedTypes.ts'

export type {
  PostCodePayload,
  PostContentMode,
  PostEmbedBlock,
  PostEmbedChrome,
  PostRawDocument,
}

export type ContentStatus = 'draft' | 'published' | 'scheduled' | 'archived'

export type PostVisibility = 'public' | 'hidden' | 'private'

export type AdminPostItem = {
  id: number
  title: string
  slug: string
  summary: string | null
  content_mode: PostContentMode
  content_md: string
  content_html: string
  embeds: PostEmbedBlock[]
  raw_doc: PostRawDocument | null
  status: ContentStatus
  visibility: PostVisibility
  cover_file_id: number | null
  author_id: number
  word_count: number
  seo_title: string | null
  seo_description: string | null
  seo_keywords: string | null
  category_names: string[]
  tag_names: string[]
  published_at: string | null
  created_at: string | null
  updated_at: string | null
}

export type AdminPageItem = {
  id: number
  title: string
  slug: string
  content_md: string
  content_html: string
  status: ContentStatus
  show_in_nav: boolean
  sort_order: number
  seo_title: string | null
  seo_description: string | null
  created_at: string | null
  updated_at: string | null
}

export type AdminPostListResponse = {
  items: AdminPostItem[]
}

export type PostPreviewPayload = {
  slug: string
  content_mode: PostContentMode
  content_md: string
  embeds: PostEmbedBlock[]
  raw_doc: PostRawDocument | null
}

export type PostPreviewResponse = {
  content_mode: PostContentMode
  content_html: string
  embeds: PostEmbedBlock[]
  raw_doc: PostRawDocument | null
}

export type AdminPageListResponse = {
  items: AdminPageItem[]
}

export type PostFormPayload = {
  title: string
  slug: string
  summary: string | null
  content_mode: PostContentMode
  content_md: string
  embeds: PostEmbedBlock[]
  raw_doc: PostRawDocument | null
  status: ContentStatus
  visibility: PostVisibility
  cover_file_id: number | null
  seo_title: string | null
  seo_description: string | null
  seo_keywords: string | null
  category_names: string[]
  tag_names: string[]
  published_at: string | null
}

export type PostWritePayload = Omit<PostFormPayload, 'cover_file_id'> & {
  cover_file_id?: number
}

export type PageFormPayload = {
  title: string
  slug: string
  content_md: string
  status: ContentStatus
  show_in_nav: boolean
  sort_order: number
  seo_title: string | null
  seo_description: string | null
}

export type AdminCodeComponentItem = {
  id: number
  key: string
  title: string
  description: string | null
  category: string | null
  chrome: PostEmbedChrome
  html: string
  css: string
  js: string
  js_module: boolean
  external_styles: string[]
  external_scripts: string[]
  height: number | null
  inherit_theme: boolean
  author_id: number
  usage_count: number
  created_at: string | null
  updated_at: string | null
}

export type AdminCodeComponentListResponse = {
  items: AdminCodeComponentItem[]
}

export type CodeComponentFormPayload = {
  key: string
  title: string
  description: string | null
  category: string | null
  chrome: PostEmbedChrome
  html: string
  css: string
  js: string
  js_module: boolean
  external_styles: string[]
  external_scripts: string[]
  height: number | null
  inherit_theme: boolean
}
