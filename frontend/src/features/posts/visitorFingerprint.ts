import type {
  VisitorFingerprint,
  VisitorFingerprintLegacyRef,
} from './types.ts'

const VISITOR_ID_KEY = 'blog.public.visitor.id.v1'
const VISITOR_ID_COOKIE = 'blog_public_visitor_id_v1'
const VISITOR_ID_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 * 2
const FINGERPRINT_VERSION = 'web-v2'
const LEGACY_FINGERPRINT_VERSION = 'web-v1'

let cachedFingerprint: Promise<VisitorFingerprint> | null = null

export function getVisitorFingerprint(): Promise<VisitorFingerprint> {
  if (!cachedFingerprint) {
    cachedFingerprint = createVisitorFingerprint().catch((error) => {
      cachedFingerprint = null
      throw error
    })
  }
  return cachedFingerprint
}

async function createVisitorFingerprint(): Promise<VisitorFingerprint> {
  const { visitorId, hasExistingId } = getOrCreateVisitorId()
  const timezone = readTimezone()
  const rawLanguage = navigator.language || null
  const primaryLanguage = normalizePrimaryLanguage(rawLanguage)
  const rawPlatform = navigator.platform || null
  const platformFamily = detectOsFamily()
  const browserFamily = detectBrowserFamily()
  const screenValue =
    typeof screen !== 'undefined' && screen
      ? `${screen.width}x${screen.height}x${screen.colorDepth}`
      : null

  const browserSignals = [
    FINGERPRINT_VERSION,
    browserFamily,
    platformFamily,
    primaryLanguage ?? '',
    timezone ?? '',
    bucketHardwareConcurrency(navigator.hardwareConcurrency),
    hasTouchSupport() ? 'touch' : 'no-touch',
  ]
  const deviceSignals = [
    FINGERPRINT_VERSION,
    stableCanvasSignal(),
    stableWebglSignal(),
  ]

  const browserHash = await sha256Hex(browserSignals.join('|'))
  const deviceHash = await sha256Hex(deviceSignals.join('|'))
  const compositeHash = await sha256Hex(
    [
      FINGERPRINT_VERSION,
      browserHash,
      deviceHash,
      timezone ?? '',
      primaryLanguage ?? '',
      platformFamily,
    ].join('|'),
  )

  // 仅在检测到旧版已存 visitor_id 时携带 web-v1 摘要，供后端平滑迁移既有 post_likes 记录。
  const legacyFingerprints = hasExistingId
    ? await createLegacyV1Fingerprints({
        visitorId,
        timezone,
        language: rawLanguage,
        platform: rawPlatform,
        screenValue,
      })
    : []

  return {
    version: FINGERPRINT_VERSION,
    visitor_id: visitorId,
    browser_hash: browserHash,
    device_hash: deviceHash,
    composite_hash: compositeHash,
    timezone,
    language: primaryLanguage,
    platform: platformFamily,
    screen: screenValue,
    created_at_ms: Date.now(),
    ...(legacyFingerprints.length > 0
      ? { legacy_fingerprints: legacyFingerprints }
      : {}),
  }
}

async function createLegacyV1Fingerprints({
  visitorId,
  timezone,
  language,
  platform,
  screenValue,
}: {
  visitorId: string
  timezone: string | null
  language: string | null
  platform: string | null
  screenValue: string | null
}): Promise<VisitorFingerprintLegacyRef[]> {
  const navigatorWithMemory = navigator as Navigator & {
    deviceMemory?: number
  }
  const browserSignals = [
    navigator.userAgent,
    language,
    navigator.languages?.join(',') ?? '',
    timezone,
    platform,
    String(navigator.hardwareConcurrency ?? ''),
    String(navigatorWithMemory.deviceMemory ?? ''),
    String(navigator.maxTouchPoints ?? ''),
  ]
  const deviceSignals = [
    screenValue,
    legacyCanvasSignal(),
    legacyWebglSignal(),
    await legacyAudioSignal(),
  ]

  const browserHash = await sha256Hex(browserSignals.join('|'))
  const deviceHash = await sha256Hex(deviceSignals.join('|'))
  const withVisitorComposite = await sha256Hex(
    [
      LEGACY_FINGERPRINT_VERSION,
      visitorId,
      browserHash,
      deviceHash,
      timezone,
      language,
      platform,
      screenValue,
    ].join('|'),
  )
  const stableComposite = await sha256Hex(
    [
      LEGACY_FINGERPRINT_VERSION,
      browserHash,
      deviceHash,
      timezone,
      language,
      platform,
      screenValue,
    ].join('|'),
  )

  return [
    {
      version: LEGACY_FINGERPRINT_VERSION,
      browser_hash: browserHash,
      device_hash: deviceHash,
      composite_hash: withVisitorComposite,
      timezone,
      language,
      platform,
      screen: screenValue,
    },
    {
      version: LEGACY_FINGERPRINT_VERSION,
      browser_hash: browserHash,
      device_hash: deviceHash,
      composite_hash: stableComposite,
      timezone,
      language,
      platform,
      screen: screenValue,
    },
  ]
}

function getOrCreateVisitorId(): { visitorId: string; hasExistingId: boolean } {
  const localVisitorId = readLocalVisitorId()
  const cookieVisitorId = readVisitorIdCookie()
  if (cookieVisitorId) {
    writeVisitorId(cookieVisitorId)
    return { visitorId: cookieVisitorId, hasExistingId: true }
  }
  if (localVisitorId) {
    writeVisitorId(localVisitorId)
    return { visitorId: localVisitorId, hasExistingId: true }
  }
  const next = randomId()
  writeVisitorId(next)
  return { visitorId: next, hasExistingId: false }
}

function readLocalVisitorId(): string | null {
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY)
    if (isVisitorId(existing)) {
      return existing
    }
  } catch {
    return null
  }
  return null
}

function writeVisitorId(value: string) {
  try {
    window.localStorage.setItem(VISITOR_ID_KEY, value)
  } catch {
    // localStorage 不可用时 Cookie 仍可作为同源恢复锚点。
  }
  writeVisitorIdCookie(value)
}

function readVisitorIdCookie(): string | null {
  const prefix = `${VISITOR_ID_COOKIE}=`
  const value = document.cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix))
    ?.slice(prefix.length)
  return isVisitorId(value) ? value : null
}

function isVisitorId(value: string | null | undefined): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 16 &&
    value.length <= 128 &&
    /^[a-f0-9]+$/i.test(value)
  )
}

function writeVisitorIdCookie(value: string) {
  document.cookie = [
    `${VISITOR_ID_COOKIE}=${value}`,
    'Path=/',
    `Max-Age=${VISITOR_ID_MAX_AGE_SECONDS}`,
    'SameSite=Lax',
    location.protocol === 'https:' ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
}

function randomId(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

function readTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null
  } catch {
    return null
  }
}

function normalizePrimaryLanguage(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }
  const normalized = value.trim().replace(/_/g, '-').toLowerCase()
  if (!normalized) {
    return null
  }
  const primary = normalized.split('-')[0]
  return primary ? primary.slice(0, 16) : null
}

function detectBrowserFamily(): string {
  const navigatorWithUaData = navigator as Navigator & {
    userAgentData?: {
      brands?: Array<{ brand?: string }>
    }
  }
  const brands = (navigatorWithUaData.userAgentData?.brands ?? [])
    .map((item) => (item.brand ?? '').toLowerCase())
    .filter(Boolean)
  if (brands.length > 0) {
    if (brands.some((brand) => brand.includes('edge'))) {
      return 'edge'
    }
    if (brands.some((brand) => brand.includes('opera'))) {
      return 'opera'
    }
    if (brands.some((brand) => brand.includes('firefox'))) {
      return 'firefox'
    }
    if (brands.some((brand) => brand.includes('chromium') || brand.includes('chrome'))) {
      return 'chromium'
    }
  }

  const ua = (navigator.userAgent || '').toLowerCase()
  if (ua.includes('edg/') || ua.includes('edga/') || ua.includes('edgios/')) {
    return 'edge'
  }
  if (ua.includes('opr/') || ua.includes('opera')) {
    return 'opera'
  }
  if (ua.includes('firefox/') || ua.includes('fxios/')) {
    return 'firefox'
  }
  if (ua.includes('micromessenger')) {
    return 'wechat'
  }
  if (ua.includes('chrome/') || ua.includes('crios/') || ua.includes('chromium')) {
    return 'chromium'
  }
  if (ua.includes('safari/') && !ua.includes('chrome/')) {
    return 'safari'
  }
  return 'other'
}

function detectOsFamily(): string {
  const navigatorWithUaData = navigator as Navigator & {
    userAgentData?: {
      platform?: string
    }
  }
  const uaPlatform = (navigatorWithUaData.userAgentData?.platform ?? '').toLowerCase()
  const platform = (navigator.platform || '').toLowerCase()
  const ua = (navigator.userAgent || '').toLowerCase()
  const combined = `${uaPlatform} ${platform} ${ua}`

  if (
    combined.includes('iphone') ||
    combined.includes('ipad') ||
    combined.includes('ipod') ||
    combined.includes('ios')
  ) {
    return 'ios'
  }
  if (combined.includes('android')) {
    return 'android'
  }
  if (combined.includes('win')) {
    return 'windows'
  }
  if (combined.includes('mac')) {
    return 'macos'
  }
  if (combined.includes('cros')) {
    return 'chromeos'
  }
  if (combined.includes('linux') || combined.includes('x11')) {
    return 'linux'
  }
  return 'other'
}

function bucketHardwareConcurrency(value: number | undefined): string {
  if (!Number.isFinite(value) || !value || value <= 0) {
    return 'cores:unknown'
  }
  if (value <= 2) {
    return 'cores:<=2'
  }
  if (value <= 4) {
    return 'cores:3-4'
  }
  if (value <= 8) {
    return 'cores:5-8'
  }
  if (value <= 16) {
    return 'cores:9-16'
  }
  return 'cores:17+'
}

function hasTouchSupport(): boolean {
  return Number(navigator.maxTouchPoints ?? 0) > 0
}

function stableCanvasSignal(): string {
  try {
    const first = drawStableCanvasProbe()
    if (!first) {
      return 'canvas:none'
    }
    const second = drawStableCanvasProbe()
    if (first !== second) {
      return 'canvas:randomized'
    }
    return first
  } catch {
    return 'canvas:error'
  }
}

function drawStableCanvasProbe(): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 48
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }
  context.fillStyle = '#f7f3ec'
  context.fillRect(0, 0, 160, 48)
  context.fillStyle = '#453f39'
  context.beginPath()
  context.moveTo(14, 36)
  context.lineTo(54, 10)
  context.lineTo(94, 36)
  context.closePath()
  context.fill()
  context.strokeStyle = '#b97a8a'
  context.lineWidth = 2
  context.beginPath()
  context.arc(124, 24, 14, 0, Math.PI * 1.65)
  context.stroke()
  return canvas.toDataURL()
}

function stableWebglSignal(): string {
  try {
    const canvas = document.createElement('canvas')
    const context =
      canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    if (!context) {
      return 'webgl:none'
    }
    const gl = context as WebGLRenderingContext
    const extension = gl.getExtension('WEBGL_debug_renderer_info')
    const vendor = extension
      ? gl.getParameter(extension.UNMASKED_VENDOR_WEBGL)
      : gl.getParameter(gl.VENDOR)
    const renderer = extension
      ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    return `${normalizeWebglToken(vendor)}|${normalizeWebglToken(renderer)}`
  } catch {
    return 'webgl:error'
  }
}

function normalizeWebglToken(value: unknown): string {
  const raw = String(value ?? '').toLowerCase()
  if (!raw) {
    return 'unknown'
  }
  if (raw.includes('swiftshader') || raw.includes('llvmpipe')) {
    return 'software'
  }
  const normalized = raw
    .replace(/\b(?:0x)?[0-9a-f]{4,}\b/g, '')
    .replace(/\b\d+(?:\.\d+)+\b/g, '')
    .replace(/\bvs_\d+_\d+\b/g, '')
    .replace(/\bps_\d+_\d+\b/g, '')
    .replace(/\bdirect3d\d*\b/g, 'd3d')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return normalized.slice(0, 64) || 'unknown'
}

function legacyCanvasSignal(): string {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 80
    const context = canvas.getContext('2d')
    if (!context) {
      return 'canvas:none'
    }
    context.textBaseline = 'top'
    context.font = '16px serif'
    context.fillStyle = '#f7f3ec'
    context.fillRect(0, 0, 240, 80)
    context.fillStyle = '#453f39'
    context.fillText('blog fingerprint 2026', 12, 18)
    context.strokeStyle = '#b97a8a'
    context.beginPath()
    context.arc(128, 42, 18, 0, Math.PI * 1.7)
    context.stroke()
    return canvas.toDataURL()
  } catch {
    return 'canvas:error'
  }
}

function legacyWebglSignal(): string {
  try {
    const canvas = document.createElement('canvas')
    const context =
      canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    if (!context) {
      return 'webgl:none'
    }
    const gl = context as WebGLRenderingContext
    const extension = gl.getExtension('WEBGL_debug_renderer_info')
    const vendor = extension
      ? gl.getParameter(extension.UNMASKED_VENDOR_WEBGL)
      : gl.getParameter(gl.VENDOR)
    const renderer = extension
      ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    return `${String(vendor)}|${String(renderer)}`
  } catch {
    return 'webgl:error'
  }
}

async function legacyAudioSignal(): Promise<string> {
  try {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext
    if (!AudioContextClass) {
      return 'audio:none'
    }
    const context = new AudioContextClass()
    const value = String(context.sampleRate)
    await context.close()
    return value
  } catch {
    return 'audio:error'
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return Array.from(new Uint8Array(digest), (item) =>
    item.toString(16).padStart(2, '0'),
  ).join('')
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}
