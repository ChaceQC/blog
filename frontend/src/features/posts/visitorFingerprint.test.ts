import { afterEach, describe, expect, it, vi } from 'vitest'

const VISITOR_ID_KEY = 'blog.public.visitor.id.v1'
const VISITOR_ID_COOKIE = 'blog_public_visitor_id_v1'

describe('getVisitorFingerprint', () => {
  afterEach(() => {
    window.localStorage.clear()
    document.cookie = `${VISITOR_ID_COOKIE}=; Path=/; Max-Age=0`
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('restores the visitor id from cookie when local storage is unavailable', async () => {
    stubBrowserSignals()
    window.localStorage.setItem(VISITOR_ID_KEY, 'a'.repeat(48))
    const firstModule = await import('./visitorFingerprint.ts')
    const first = await firstModule.getVisitorFingerprint()

    vi.resetModules()
    window.localStorage.clear()
    const secondModule = await import('./visitorFingerprint.ts')
    const second = await secondModule.getVisitorFingerprint()

    expect(first.version).toBe('web-v2')
    expect(first.visitor_id).toBe(second.visitor_id)
    expect(first.browser_hash).toBe(second.browser_hash)
    expect(first.device_hash).toBe(second.device_hash)
    expect(first.composite_hash).toBe(second.composite_hash)
    expect(window.localStorage.getItem(VISITOR_ID_KEY)).toBe(first.visitor_id)
  })

  it('prefers the cookie visitor id when local storage has drifted', async () => {
    stubBrowserSignals()
    window.localStorage.setItem(VISITOR_ID_KEY, 'a'.repeat(48))
    const firstModule = await import('./visitorFingerprint.ts')
    const first = await firstModule.getVisitorFingerprint()

    vi.resetModules()
    window.localStorage.setItem(VISITOR_ID_KEY, 'b'.repeat(48))
    const secondModule = await import('./visitorFingerprint.ts')
    const second = await secondModule.getVisitorFingerprint()

    expect(second.visitor_id).toBe(first.visitor_id)
    expect(second.composite_hash).toBe(first.composite_hash)
    expect(window.localStorage.getItem(VISITOR_ID_KEY)).toBe(first.visitor_id)
  })

  it('keeps web-v2 hashes stable across browser minor updates, display switches, language order, and audio changes', async () => {
    stubBrowserSignals({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/135.0.0.1 Safari/537.36',
      screenWidth: 1920,
      screenHeight: 1080,
      languages: ['zh-CN', 'en-US'],
      audioSampleRate: 48000,
      webglRenderer:
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11-31.0.15.5123)',
    })
    window.localStorage.setItem(VISITOR_ID_KEY, 'a'.repeat(48))
    const firstModule = await import('./visitorFingerprint.ts')
    const first = await firstModule.getVisitorFingerprint()

    vi.resetModules()
    stubBrowserSignals({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/136.0.7103.48 Safari/537.36',
      screenWidth: 2560,
      screenHeight: 1440,
      languages: ['zh-Hans-CN', 'ja'],
      audioSampleRate: 44100,
      webglRenderer:
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_1 ps_5_1, D3D11-32.0.15.6614)',
    })
    const secondModule = await import('./visitorFingerprint.ts')
    const second = await secondModule.getVisitorFingerprint()

    expect(first.version).toBe('web-v2')
    expect(second.version).toBe('web-v2')
    expect(second.visitor_id).toBe(first.visitor_id)
    expect(second.browser_hash).toBe(first.browser_hash)
    expect(second.device_hash).toBe(first.device_hash)
    expect(second.composite_hash).toBe(first.composite_hash)
    expect(second.language).toBe('zh')
    expect(second.platform).toBe('windows')
  })

  it('normalizes randomized canvas noise so anti-fingerprinting browsers stay stable', async () => {
    let callCount = 0
    stubBrowserSignals({
      canvasDataUrl: () => {
        callCount += 1
        return `data:image/png;base64,noisy-${callCount}`
      },
    })
    window.localStorage.setItem(VISITOR_ID_KEY, 'c'.repeat(48))
    const firstModule = await import('./visitorFingerprint.ts')
    const first = await firstModule.getVisitorFingerprint()

    vi.resetModules()
    stubBrowserSignals({
      canvasDataUrl: () => {
        callCount += 1
        return `data:image/png;base64,other-noisy-${callCount}`
      },
    })
    const secondModule = await import('./visitorFingerprint.ts')
    const second = await secondModule.getVisitorFingerprint()

    expect(second.device_hash).toBe(first.device_hash)
    expect(second.composite_hash).toBe(first.composite_hash)
  })

  it('attaches web-v1 legacy fingerprints only when an existing visitor id is present', async () => {
    stubBrowserSignals()
    const freshModule = await import('./visitorFingerprint.ts')
    const fresh = await freshModule.getVisitorFingerprint()

    expect(fresh.legacy_fingerprints).toBeUndefined()

    vi.resetModules()
    stubBrowserSignals()
    const returningModule = await import('./visitorFingerprint.ts')
    const returning = await returningModule.getVisitorFingerprint()

    expect(returning.visitor_id).toBe(fresh.visitor_id)
    expect(returning.legacy_fingerprints).toHaveLength(2)
    expect(returning.legacy_fingerprints?.[0]?.version).toBe('web-v1')
    expect(returning.legacy_fingerprints?.[0]?.composite_hash).not.toBe(
      returning.legacy_fingerprints?.[1]?.composite_hash,
    )
  })
})

function stubBrowserSignals(
  overrides: {
    userAgent?: string
    screenWidth?: number
    screenHeight?: number
    languages?: string[]
    audioSampleRate?: number
    webglRenderer?: string
    canvasDataUrl?: () => string
  } = {},
) {
  vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
    resolvedOptions: () => ({ timeZone: 'Asia/Shanghai' }),
  } as Intl.DateTimeFormat)
  vi.stubGlobal(
    'screen',
    {
      width: overrides.screenWidth ?? 1536,
      height: overrides.screenHeight ?? 864,
      colorDepth: 24,
    } satisfies Partial<Screen>,
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (contextId: string) => {
      if (contextId === '2d') {
        return {
          set textBaseline(_value: string) {},
          set font(_value: string) {},
          set fillStyle(_value: string) {},
          set strokeStyle(_value: string) {},
          set lineWidth(_value: number) {},
          fillRect: vi.fn(),
          fillText: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          closePath: vi.fn(),
          fill: vi.fn(),
          arc: vi.fn(),
          stroke: vi.fn(),
        } as unknown as CanvasRenderingContext2D
      }
      return {
        VENDOR: 0x1f00,
        RENDERER: 0x1f01,
        getExtension: vi.fn(() => null),
        getParameter: vi.fn((parameter: number) =>
          parameter === 0x1f00
            ? 'Google Inc. (NVIDIA)'
            : (overrides.webglRenderer ?? 'stable-renderer'),
        ),
      } as unknown as WebGLRenderingContext
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() =>
    overrides.canvasDataUrl
      ? overrides.canvasDataUrl()
      : 'data:image/png;base64,stable-canvas',
  )
  const sampleRate = overrides.audioSampleRate ?? 48000
  class StubAudioContext {
    sampleRate = sampleRate

    close() {
      return Promise.resolve()
    }
  }
  vi.stubGlobal('AudioContext', StubAudioContext)
  Object.defineProperty(window.navigator, 'userAgent', {
    configurable: true,
    value:
      overrides.userAgent ??
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/135.0.0.1 Safari/537.36',
  })
  Object.defineProperty(window.navigator, 'language', {
    configurable: true,
    value: overrides.languages?.[0] ?? 'zh-CN',
  })
  Object.defineProperty(window.navigator, 'languages', {
    configurable: true,
    value: overrides.languages ?? ['zh-CN', 'zh'],
  })
  Object.defineProperty(window.navigator, 'platform', {
    configurable: true,
    value: 'Win32',
  })
  Object.defineProperty(window.navigator, 'hardwareConcurrency', {
    configurable: true,
    value: 8,
  })
  Object.defineProperty(window.navigator, 'maxTouchPoints', {
    configurable: true,
    value: 0,
  })
}
