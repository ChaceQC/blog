import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type FetchResolve = (response: Response) => void
type MockSaltSocketInstance = EventTarget & {
  readonly url: string
  readyState: number
  sentPayloads: unknown[]
  close: () => void
  closeWithCode: (code: number) => void
}

let restoreDocumentCookie: (() => void) | undefined
let restoreWindowListeners: (() => void) | undefined
const saltSessionScopes = new Map<string, 'admin' | 'public'>()
let saltWebSocketInstances: MockSaltSocketInstance[] = []
let saltWebSocketRespondToPing = true
let saltWebSocketCloseCodeOnSaltRequest: number | null = null
let saltWebSocketCloseAfterSaltRequests: number | null = null
let saltWebSocketSaltRequestCount = 0

describe('getEncryptionSession', () => {
  beforeEach(() => {
    vi.resetModules()
    saltSessionScopes.clear()
    saltWebSocketInstances = []
    saltWebSocketRespondToPing = true
    saltWebSocketCloseCodeOnSaltRequest = null
    saltWebSocketCloseAfterSaltRequests = null
    saltWebSocketSaltRequestCount = 0
    vi.useFakeTimers()
    restoreWindowListeners = trackWindowListeners()
    stubBrowserCrypto()
    stubSaltWebSocket()
  })

  afterEach(() => {
    restoreWindowListeners?.()
    restoreWindowListeners = undefined
    restoreDocumentCookie?.()
    restoreDocumentCookie = undefined
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps shared session negotiation alive when one caller aborts', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/api/test')
    const cookieWrites = captureCookieWrites()
    let resolveFetch: FetchResolve | undefined
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve
    })
    const fetchMock = vi.fn<typeof fetch>(() => fetchPromise)
    vi.stubGlobal('fetch', fetchMock)

    const { getEncryptionSession } = await import('./encryption.ts')

    const firstController = new AbortController()
    const secondController = new AbortController()
    const firstSession = getEncryptionSession(
      'content-v1',
      'public',
      firstController.signal,
    )
    const firstResult = expect(firstSession).rejects.toMatchObject({
      name: 'AbortError',
    })
    const secondSession = getEncryptionSession(
      'content-v1',
      'public',
      secondController.signal,
    )

    firstController.abort()

    await firstResult
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty('signal')

    resolveFetch?.(
      new Response(
        JSON.stringify({
          session_id: 'session-1',
          scope: 'public',
          server_public_key: {
            kty: 'EC',
            crv: 'P-256',
            x: 'server-x',
            y: 'server-y',
          },
          context_seed: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          profiles: ['content-v1'],
          expires_at: '2099-01-01T00:00:00Z',
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        },
      ),
    )

    await expect(secondSession).resolves.toMatchObject({
      id: 'session-1',
      scope: 'public',
      profiles: ['content-v1'],
    })
    expect(cookieWrites).toHaveLength(0)
  })

  it('does not rewrite esid cookies just for cached request headers', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    const cookieWrites = captureCookieWrites()
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      const scope = url.includes('/admin/') ? 'admin' : 'public'
      return Promise.resolve(
        new Response(
          JSON.stringify({
            session_id: `${scope}-session`,
            scope,
            server_public_key: {
              kty: 'EC',
              crv: 'P-256',
              x: 'server-x',
              y: 'server-y',
            },
            context_seed: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            profiles:
              scope === 'admin' ? ['sensitive-v1', 'content-v1'] : ['content-v1'],
            expires_at: '2099-01-01T00:00:00Z',
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
            },
          },
        ),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const publicSession = await getEncryptionSession('content-v1', 'public')
    await createEncryptionRequestHeaders(publicSession, 'content-v1')
    const adminSession = await getEncryptionSession('sensitive-v1', 'admin')
    await createEncryptionRequestHeaders(adminSession, 'sensitive-v1')
    await createEncryptionRequestHeaders(publicSession, 'content-v1')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(cookieWrites).toHaveLength(2)
    expect(cookieWrites[0]).toContain('Path=/api/public')
    expect(cookieWrites[1]).toContain('Path=/api/admin')
  })

  it('keeps esid cookie stable while issuing one-time esid salts', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    const cookieWrites = captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    const firstHeaders = await createEncryptionRequestHeaders(session, 'content-v1')
    const secondHeaders = await createEncryptionRequestHeaders(session, 'content-v1')

    expect(firstHeaders['X-Encryption-Esid-Salt']).toBe('lease-1')
    expect(secondHeaders['X-Encryption-Esid-Salt']).toBe('lease-3')
    expect(cookieWrites).toHaveLength(1)
    const publicEsid = readCookieValue(cookieWrites[0])
    expect(publicEsid).toBeTruthy()
    expect(publicEsid.length).toBeLessThan(ESID_COOKIE_SIZE_LIMIT)
  })

  it('opens the salt websocket before creating the esid cookie', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    const cookieWrites = captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))
    vi.mocked(crypto.subtle.sign).mockRejectedValueOnce(
      new Error('esid signing failed'),
    )

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).rejects.toThrow('esid signing failed')

    expect(saltWebSocketInstances).toHaveLength(1)
    expect(saltWebSocketInstances[0]?.sentPayloads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'salt_batch_request',
          items: expect.arrayContaining([
            expect.objectContaining({ purpose: 'esid' }),
            expect.objectContaining({ purpose: 'response' }),
          ]),
        }),
      ]),
    )
    expect(cookieWrites).toHaveLength(0)
  })

  it('shares one opening salt websocket across concurrent requests', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    await Promise.all([
      createEncryptionRequestHeaders(session, 'content-v1'),
      createEncryptionRequestHeaders(session, 'content-v1'),
    ])

    expect(saltWebSocketInstances).toHaveLength(1)
  })

  it('keeps the salt websocket alive with encrypted heartbeat pongs', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    await createEncryptionRequestHeaders(session, 'content-v1')
    const socket = saltWebSocketInstances[0]
    expect(socket).toBeDefined()

    await vi.advanceTimersByTimeAsync(25_000)

    expect(socket?.sentPayloads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'ping',
          seq: 1,
        }),
      ]),
    )
    expect(socket?.readyState).toBe(WebSocket.OPEN)
  })

  it('reconnects the salt websocket after missed heartbeat pongs', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    vi.spyOn(Math, 'random').mockReturnValue(0)
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    saltWebSocketRespondToPing = false
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    await createEncryptionRequestHeaders(session, 'content-v1')
    const firstSocket = saltWebSocketInstances[0]
    expect(firstSocket).toBeDefined()

    await vi.advanceTimersByTimeAsync(75_000)
    expect(firstSocket?.readyState).toBe(WebSocket.CLOSED)

    await vi.advanceTimersByTimeAsync(1_000)

    expect(saltWebSocketInstances.length).toBeGreaterThan(1)
    expect(saltWebSocketInstances.at(-1)?.readyState).toBe(WebSocket.OPEN)
  })

  it('does not reconnect the salt websocket after policy close', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    vi.spyOn(Math, 'random').mockReturnValue(0)
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    saltWebSocketCloseCodeOnSaltRequest = 1008
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    const request = createEncryptionRequestHeaders(session, 'content-v1')
    await expect(request).rejects.toThrow('salt lease socket closed by policy')

    await vi.advanceTimersByTimeAsync(30_000)

    expect(saltWebSocketInstances).toHaveLength(1)
  })

  it('maps salt policy closes to a public rate-limit api error', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    saltWebSocketCloseCodeOnSaltRequest = 1008
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { apiGetEncrypted } = await import('./client.ts')

    await expect(
      apiGetEncrypted('/public/posts?limit=1&offset=0', 'content-v1', {
        encryptionScope: 'public',
      }),
    ).rejects.toMatchObject({
      message: '您的访问太频繁，请稍后重试',
      status: 429,
    })
  })

  it('maps public encryption session rate limits to a public rate-limit api error', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: 'Too many attempts' }), {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
          },
        }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { apiGetEncrypted } = await import('./client.ts')

    await expect(
      apiGetEncrypted('/public/posts?limit=1&offset=0', 'content-v1', {
        encryptionScope: 'public',
      }),
    ).rejects.toMatchObject({
      message: '您的访问太频繁，请稍后重试',
      status: 429,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(saltWebSocketInstances).toHaveLength(0)
  })

  it('discards a reserved response salt after a network failure', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const encryption = await import('./encryption.ts')
    const session = await encryption.getEncryptionSession('content-v1', 'public')
    let responseSaltId: string | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_, init) => {
        responseSaltId = new Headers(init?.headers).get(
          'X-Encryption-Response-Salt',
        )
        return Promise.reject(new TypeError('network failed'))
      }),
    )
    const { apiGetEncrypted } = await import('./client.ts')

    await expect(
      apiGetEncrypted('/public/posts?limit=1&offset=0', 'content-v1', {
        encryptionScope: 'public',
      }),
    ).rejects.toThrow('network failed')

    expect(responseSaltId).toBeTruthy()
    if (!responseSaltId) {
      throw new Error('response salt was not captured')
    }
    await expect(
      encryption.decryptEncryptedResponse(
        encryptedEnvelope(responseSaltId),
        'content-v1',
        session,
      ),
    ).rejects.toThrow('响应 salt 不存在或已使用')
  })

  it('discards a reserved response salt after an HTTP failure', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const encryption = await import('./encryption.ts')
    const session = await encryption.getEncryptionSession('content-v1', 'public')
    let responseSaltId: string | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_, init) => {
        responseSaltId = new Headers(init?.headers).get(
          'X-Encryption-Response-Salt',
        )
        return Promise.resolve(
          new Response(JSON.stringify({ detail: 'server failed' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }),
    )
    const { apiGetEncrypted } = await import('./client.ts')

    await expect(
      apiGetEncrypted('/public/posts?limit=1&offset=0', 'content-v1', {
        encryptionScope: 'public',
      }),
    ).rejects.toMatchObject({ status: 500 })

    expect(responseSaltId).toBeTruthy()
    if (!responseSaltId) {
      throw new Error('response salt was not captured')
    }
    await expect(
      encryption.decryptEncryptedResponse(
        encryptedEnvelope(responseSaltId),
        'content-v1',
        session,
      ),
    ).rejects.toThrow('响应 salt 不存在或已使用')
  })

  it('blocks queued salt requests during policy cooldown without opening more websockets', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    saltWebSocketCloseCodeOnSaltRequest = 1008
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    const results = await Promise.allSettled([
      createEncryptionRequestHeaders(session, 'content-v1'),
      createEncryptionRequestHeaders(session, 'content-v1'),
      createEncryptionRequestHeaders(session, 'content-v1'),
    ])

    expect(results).toHaveLength(3)
    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(
      results.map((result) =>
        result.status === 'rejected' ? String(result.reason) : '',
      ),
    ).toEqual([
      expect.stringContaining('policy'),
      expect.stringContaining('policy'),
      expect.stringContaining('policy'),
    ])
    expect(saltWebSocketInstances).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(999)
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).rejects.toThrow('temporarily blocked by policy')
    expect(saltWebSocketInstances).toHaveLength(1)

    saltWebSocketCloseCodeOnSaltRequest = null
    await vi.advanceTimersByTimeAsync(2)
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).resolves.toEqual(
      expect.objectContaining({
        'X-Encryption-Session': 'public-session',
      }),
    )
    expect(saltWebSocketInstances).toHaveLength(2)
  })

  it('uses the remaining local salt message window for policy cooldown', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    captureCookieWrites()
    saltWebSocketCloseAfterSaltRequests = 31
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    for (let index = 0; index < 30; index += 1) {
      await createEncryptionRequestHeaders(session, 'content-v1')
      await vi.advanceTimersByTimeAsync(1_000)
    }
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).rejects.toThrow('salt lease socket closed by policy')
    expect(saltWebSocketInstances).toHaveLength(1)

    saltWebSocketCloseAfterSaltRequests = null
    await vi.advanceTimersByTimeAsync(29_000)
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).rejects.toThrow('temporarily blocked by policy')
    expect(saltWebSocketInstances).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1_251)
    await expect(
      createEncryptionRequestHeaders(session, 'content-v1'),
    ).resolves.toEqual(
      expect.objectContaining({
        'X-Encryption-Session': 'public-session',
      }),
    )
    expect(saltWebSocketInstances).toHaveLength(2)
  })

  it('uses distinct esid cookie names per session and clears replaced cookies', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    const cookieWrites = captureCookieWrites()
    let sessionCounter = 0
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => {
        sessionCounter += 1
        return Promise.resolve(
          new Response(
            JSON.stringify({
              session_id: `public-session-${sessionCounter}`,
              scope: 'public',
              server_public_key: {
                kty: 'EC',
                crv: 'P-256',
                x: 'server-x',
                y: 'server-y',
              },
              context_seed: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
              profiles: ['content-v1'],
              expires_at: '2099-01-01T00:00:00Z',
            }),
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json',
              },
            },
          ),
        )
      }),
    )

    const {
      createEncryptionRequestHeaders,
      createFreshEncryptionSession,
      getEncryptionSession,
    } = await import('./encryption.ts')

    const firstSession = await getEncryptionSession('content-v1', 'public')
    await createEncryptionRequestHeaders(firstSession, 'content-v1')
    const secondSession = await createFreshEncryptionSession('public')
    await createEncryptionRequestHeaders(secondSession, 'content-v1')

    expect(cookieWrites).toHaveLength(3)
    const firstCookieName = readCookieName(cookieWrites[0] ?? '')
    const clearedCookieName = readCookieName(cookieWrites[1] ?? '')
    const secondCookieName = readCookieName(cookieWrites[2] ?? '')

    expect(firstCookieName).toMatch(/^esid_[0-9a-f]{16}$/)
    expect(secondCookieName).toMatch(/^esid_[0-9a-f]{16}$/)
    expect(firstCookieName).toBe(await expectedEsidCookieName('public-session-1'))
    expect(secondCookieName).toBe(await expectedEsidCookieName('public-session-2'))
    expect(firstCookieName).not.toBe(secondCookieName)
    expect(clearedCookieName).toBe(firstCookieName)
    expect(cookieWrites[1]).toContain('Max-Age=0')
    expect(cookieWrites[1]).toContain('Path=/api/public')
  })

  it('clears active session esid cookies on non-persisted pagehide', async () => {
    vi.setSystemTime(new Date('2026-06-23T00:00:00Z'))
    window.history.replaceState({}, '', '/')
    const cookieWrites = captureCookieWrites()
    vi.stubGlobal('fetch', sessionFetchMock('public-session', 'public'))

    const { createEncryptionRequestHeaders, getEncryptionSession } = await import(
      './encryption.ts'
    )

    const session = await getEncryptionSession('content-v1', 'public')
    await createEncryptionRequestHeaders(session, 'content-v1')
    const cookieName = readCookieName(cookieWrites[0] ?? '')

    const pageHideEvent = new Event('pagehide') as PageTransitionEvent
    Object.defineProperty(pageHideEvent, 'persisted', { value: false })
    window.dispatchEvent(pageHideEvent)

    expect(cookieWrites).toHaveLength(2)
    expect(readCookieName(cookieWrites[1] ?? '')).toBe(cookieName)
    expect(cookieWrites[1]).toContain('Max-Age=0')
  })
})

function trackWindowListeners(): () => void {
  const registered: Array<{
    type: string
    listener: EventListenerOrEventListenerObject
    options?: boolean | AddEventListenerOptions
  }> = []
  const originalAddEventListener = window.addEventListener.bind(window)
  const spy = vi
    .spyOn(window, 'addEventListener')
    .mockImplementation((type, listener, options) => {
      registered.push({ type, listener, options })
      originalAddEventListener(type, listener, options)
    })
  return () => {
    spy.mockRestore()
    for (const entry of registered) {
      window.removeEventListener(entry.type, entry.listener, entry.options)
    }
  }
}

function captureCookieWrites(): string[] {
  const writes: string[] = []
  const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'cookie')
  let cookieValue = ''

  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => cookieValue,
    set: (value: string) => {
      cookieValue = value
      writes.push(value)
    },
  })
  restoreDocumentCookie = () => {
    if (originalDescriptor) {
      Object.defineProperty(document, 'cookie', originalDescriptor)
      return
    }
    delete (document as { cookie?: string }).cookie
  }
  return writes
}

function encryptedEnvelope(saltId: string) {
  return {
    session_id: 'public-session',
    profile: 'content-v1' as const,
    salt_id: saltId,
    nonce: 'test-nonce',
    ciphertext: 'test-ciphertext',
  }
}

const ESID_COOKIE_SIZE_LIMIT = 512

async function expectedEsidCookieName(sessionId: string): Promise<string> {
  const digest = new Uint8Array(
    deterministicTestSha256(toArrayBuffer(new TextEncoder().encode(sessionId))),
  )
  const hex = Array.from(digest.slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return `esid_${hex}`
}

function deterministicTestSha256(buffer: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buffer)
  const output = new Uint8Array(32)
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let index = 0; index < bytes.length; index += 1) {
    const value = bytes[index] ?? 0
    h1 = Math.imul(h1 ^ value, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (value + index + 1), 0x85ebca6b) >>> 0
  }
  for (let index = 0; index < output.length; index += 1) {
    h1 = Math.imul(h1 ^ (index + 0x55), 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ h1, 0x27d4eb2d) >>> 0
    output[index] = (h1 ^ (h2 >>> 16)) & 0xff
  }
  return output.buffer
}

function readCookieName(cookieWrite: string): string {
  return cookieWrite.split(';')[0]?.split('=')[0] ?? ''
}

function readCookieValue(cookieWrite: string): string {
  const value = cookieWrite.split(';')[0]?.split('=').slice(1).join('=') ?? ''
  return decodeURIComponent(value)
}

function stubBrowserCrypto(): void {
  const keyPair = {
    privateKey: {} as CryptoKey,
    publicKey: {} as CryptoKey,
  }
  const sharedSecret = new Uint8Array(32)

  vi.stubGlobal('crypto', {
    subtle: {
      decrypt: vi.fn().mockImplementation((_: AesGcmParams, __, data) => {
        return Promise.resolve(toArrayBuffer(data))
      }),
      deriveBits: vi.fn().mockResolvedValue(sharedSecret.buffer),
      deriveKey: vi.fn().mockResolvedValue({} as CryptoKey),
      digest: vi.fn().mockImplementation((_: AlgorithmIdentifier, data: BufferSource) => {
        return Promise.resolve(deterministicTestSha256(toArrayBuffer(data)))
      }),
      encrypt: vi.fn().mockImplementation((_: AesGcmParams, __, data) => {
        return Promise.resolve(toArrayBuffer(data))
      }),
      exportKey: vi.fn().mockResolvedValue({
        kty: 'EC',
        crv: 'P-256',
        x: 'client-x',
        y: 'client-y',
      }),
      generateKey: vi.fn().mockResolvedValue(keyPair),
      importKey: vi.fn().mockResolvedValue({} as CryptoKey),
      sign: vi.fn().mockResolvedValue(new Uint8Array(32).buffer),
    },
    getRandomValues: <T extends ArrayBufferView | null>(array: T): T => array,
  } as unknown as Crypto)
}

function stubSaltWebSocket(): void {
  class MockWebSocket extends EventTarget {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    readyState = MockWebSocket.CONNECTING
    readonly url: string
    sentPayloads: unknown[] = []
    leaseCounter = 0

    constructor(url: string) {
      super()
      this.url = url
      saltWebSocketInstances.push(this)
      queueMicrotask(() => {
        this.readyState = MockWebSocket.OPEN
        this.dispatchEvent(new Event('open'))
      })
    }

    send(data: string): void {
      const frame = JSON.parse(data) as {
        session_id: string
        ciphertext: string
      }
      const payload = decodeFramePayload(frame)
      this.sentPayloads.push(payload)
      saltSessionScopes.set(
        frame.session_id,
        this.url.includes('/admin/') ? 'admin' : 'public',
      )
      if (isPingPayload(payload)) {
        if (!saltWebSocketRespondToPing) {
          return
        }
        queueMicrotask(() => {
          this.dispatchEvent(
            new MessageEvent('message', {
              data: JSON.stringify({
                type: 'pong',
                frame: encodeFramePayload(frame.session_id, {
                  kind: 'pong',
                  seq: payload.seq,
                  ts: payload.ts,
                }),
              }),
            }),
          )
        })
        return
      }
      saltWebSocketSaltRequestCount += 1
      if (
        saltWebSocketCloseAfterSaltRequests !== null &&
        saltWebSocketSaltRequestCount >= saltWebSocketCloseAfterSaltRequests
      ) {
        this.closeWithCode(1008)
        return
      }
      if (saltWebSocketCloseCodeOnSaltRequest !== null) {
        this.closeWithCode(saltWebSocketCloseCodeOnSaltRequest)
        return
      }
      queueMicrotask(() => {
        const scope = this.url.includes('/admin/') ? 'admin' : 'public'
        const requests = saltLeaseRequestsFromPayload(payload)
        this.dispatchEvent(
          new MessageEvent('message', {
            data: JSON.stringify({
              type: 'salt_leases',
              frames: requests.map((request) => {
                this.leaseCounter += 1
                return encodeFramePayload(frame.session_id, {
                  lease_id: `lease-${this.leaseCounter}`,
                  purpose: request.purpose,
                  scope,
                  profile: request.profile,
                  salt: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
                  expires_at: 4_071_398_400,
                })
              }),
            }),
          }),
        )
      })
    }

    close(): void {
      this.closeWithCode(1000)
    }

    closeWithCode(code: number): void {
      this.readyState = MockWebSocket.CLOSED
      this.dispatchEvent(new CloseEvent('close', { code }))
    }
  }

  vi.stubGlobal('WebSocket', MockWebSocket)
}

function sessionFetchMock(
  sessionId: string,
  scope: 'admin' | 'public',
): typeof fetch {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          session_id: sessionId,
          scope,
          server_public_key: {
            kty: 'EC',
            crv: 'P-256',
            x: 'server-x',
            y: 'server-y',
          },
          context_seed: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          profiles: scope === 'admin' ? ['sensitive-v1', 'content-v1'] : ['content-v1'],
          expires_at: '2099-01-01T00:00:00Z',
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        },
      ),
    ),
  )
}

function isPingPayload(value: unknown): value is { kind: 'ping'; seq: number; ts: number } {
  if (!value || typeof value !== 'object') {
    return false
  }
  const payload = value as { kind?: unknown; seq?: unknown; ts?: unknown }
  return (
    payload.kind === 'ping' &&
    typeof payload.seq === 'number' &&
    typeof payload.ts === 'number'
  )
}

function isSaltRequestPayload(value: unknown): value is {
  kind: 'salt_request'
  purpose: 'esid' | 'login_capsule' | 'request' | 'response'
  profile: 'sensitive-v1' | 'content-v1' | null
  count: number
} {
  if (!value || typeof value !== 'object') {
    return false
  }
  const payload = value as { kind?: unknown; purpose?: unknown; profile?: unknown }
  return (
    payload.kind === 'salt_request' &&
    typeof payload.purpose === 'string' &&
    (payload.profile === null || typeof payload.profile === 'string')
  )
}

function isSaltBatchRequestPayload(value: unknown): value is {
  kind: 'salt_batch_request'
  items: Array<{
    purpose: 'esid' | 'login_capsule' | 'request' | 'response'
    profile: 'sensitive-v1' | 'content-v1' | null
    count: number
  }>
} {
  if (!value || typeof value !== 'object') {
    return false
  }
  const payload = value as { kind?: unknown; items?: unknown }
  return payload.kind === 'salt_batch_request' && Array.isArray(payload.items)
}

function saltLeaseRequestsFromPayload(value: unknown): Array<{
  purpose: 'esid' | 'login_capsule' | 'request' | 'response'
  profile: 'sensitive-v1' | 'content-v1' | null
}> {
  if (isSaltBatchRequestPayload(value)) {
    return value.items.flatMap((item) =>
      Array.from({ length: item.count }, () => ({
        purpose: item.purpose,
        profile: item.profile,
      })),
    )
  }
  if (isSaltRequestPayload(value)) {
    return Array.from({ length: value.count }, () => ({
      purpose: value.purpose,
      profile: value.profile,
    }))
  }
  return [{ purpose: 'esid', profile: null }]
}

function encodeFramePayload(
  sessionId: string,
  payload: Record<string, unknown>,
): {
  session_id: string
  wrap_salt: string
  nonce: string
  ciphertext: string
} {
  return {
    session_id: sessionId,
    wrap_salt: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    nonce: 'AAAAAAAAAAAAAAAA',
    ciphertext: base64urlEncode(new TextEncoder().encode(JSON.stringify(payload))),
  }
}

function decodeFramePayload(frame: { ciphertext: string }): unknown {
  return JSON.parse(new TextDecoder().decode(base64urlDecode(frame.ciphertext)))
}

function toArrayBuffer(data: BufferSource): ArrayBuffer {
  const bytes =
    data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  const output = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(output).set(bytes)
  return output
}

function base64urlEncode(value: Uint8Array): string {
  const binary = Array.from(value, (byte) => String.fromCharCode(byte)).join('')
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64urlDecode(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`
  const binary = atob(padded)
  return toArrayBuffer(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}
