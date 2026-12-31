export type PostContentMode = 'markdown' | 'html'
export type PostEmbedChrome = 'card' | 'bare'

export type PostCodePayload = {
  html: string
  css: string
  js: string
  js_module: boolean
  external_styles: string[]
  external_scripts: string[]
  height: number | null
  inherit_theme: boolean
}

export type PostEmbedBlock = PostCodePayload & {
  key: string
  title: string
  chrome: PostEmbedChrome
}

export type PostRawDocument = PostCodePayload

export const EMBED_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/
export const EMBED_PLACEHOLDER_PATTERN = /::embed\[([a-z0-9][a-z0-9_-]{0,47})\]/g

export function createEmptyCodePayload(): PostCodePayload {
  return {
    html: '',
    css: '',
    js: '',
    js_module: false,
    external_styles: [],
    external_scripts: [],
    height: null,
    inherit_theme: true,
  }
}

export function createEmptyEmbedBlock(existingKeys: string[]): PostEmbedBlock {
  const occupied = new Set(existingKeys.map((item) => item.trim().toLowerCase()))
  let index = 1
  while (occupied.has(`demo-${index}`)) {
    index += 1
  }

  return {
    ...createEmptyCodePayload(),
    key: `demo-${index}`,
    title: `交互组件 ${index}`,
    chrome: 'card',
  }
}

export function countEmbedReferences(contentMd: string, key: string): number {
  const trimmed = key.trim()
  if (!trimmed) {
    return 0
  }
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`::embed\\[${escaped}\\]`, 'g')
  return contentMd.match(pattern)?.length ?? 0
}

export function extractEmbedKeys(contentMd: string): string[] {
  const keys: string[] = []
  const seen = new Set<string>()
  const pattern = new RegExp(EMBED_PLACEHOLDER_PATTERN.source, 'g')
  for (const match of contentMd.matchAll(pattern)) {
    const key = match[1]
    if (key && !seen.has(key)) {
      seen.add(key)
      keys.push(key)
    }
  }
  return keys
}

export function buildDuplicateEmbedKey(
  sourceKey: string,
  existingKeys: string[],
): string {
  const used = new Set(existingKeys.map((item) => item.trim().toLowerCase()))
  const sanitizedBase = sourceKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
  const base = sanitizedBase ? sanitizedBase.slice(0, 38) : 'embed'
  let candidate = `${base}-copy`
  let index = 2
  while (used.has(candidate) || !EMBED_KEY_PATTERN.test(candidate)) {
    const suffix = `-copy-${index}`
    candidate = `${base.slice(0, Math.max(1, 48 - suffix.length))}${suffix}`
    index += 1
  }
  return candidate
}

export function resolveAvailableEmbedKey(
  preferredKey: string,
  existingKeys: string[],
): string {
  const trimmed = preferredKey.trim().toLowerCase()
  const used = new Set(existingKeys.map((item) => item.trim().toLowerCase()))
  if (EMBED_KEY_PATTERN.test(trimmed) && !used.has(trimmed)) {
    return trimmed
  }
  return buildDuplicateEmbedKey(trimmed, existingKeys)
}
