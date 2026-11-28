import { useEffect, useRef } from 'react'

type InkParticle = {
  angle: number
  dist: number
  maxDist: number
  radius: number
  stretch: number
}

type InkBloom = {
  x: number
  y: number
  startTime: number
  duration: number
  maxRadius: number
  variant: 'plum' | 'ink'
  rotation: number
  lobes: number[]
  satellites: InkParticle[]
}

const INTERACTIVE_SELECTOR = [
  'a',
  'button',
  'input',
  'textarea',
  'select',
  'label',
  '[role="button"]',
  '[contenteditable="true"]',
  '.site-header',
  '.post-detail-actions',
  '.post-cover-lightbox',
  '.post-toc-sheet',
  '.taxonomy-modal',
  '.admin-shell',
  'pre',
  'code',
].join(',')

const BLOOM_DURATION_MS = 820
const MAX_ACTIVE_BLOOMS = 6

/**
 * Pure 2D Canvas click ink bloom — zero SVG filter rasterization per frame,
 * stays locked at 60fps while drawing organic paper-seeping ink stains.
 */
export function InkClickBloom({ enabled = true }: { enabled?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !enabled) {
      return
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReduced) {
      return
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let rafId = 0
    let seedCounter = 1
    const blooms: InkBloom[] = []

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const drawOrganicBlob = (
      x: number,
      y: number,
      radius: number,
      rotation: number,
      lobes: number[],
    ) => {
      const count = lobes.length
      const pts: Array<[number, number]> = []
      for (let i = 0; i < count; i += 1) {
        const angle = rotation + (i / count) * Math.PI * 2
        const r = radius * lobes[i]
        pts.push([x + Math.cos(angle) * r, y + Math.sin(angle) * r])
      }
      ctx.beginPath()
      const last = pts[count - 1]
      const first = pts[0]
      ctx.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2)
      for (let i = 0; i < count; i += 1) {
        const curr = pts[i]
        const next = pts[(i + 1) % count]
        const mx = (curr[0] + next[0]) / 2
        const my = (curr[1] + next[1]) / 2
        ctx.quadraticCurveTo(curr[0], curr[1], mx, my)
      }
      ctx.closePath()
    }

    const render = (now: number) => {
      ctx.clearRect(0, 0, width, height)

      for (let i = blooms.length - 1; i >= 0; i -= 1) {
        const b = blooms[i]
        const elapsed = now - b.startTime
        const t = elapsed / b.duration
        if (t >= 1) {
          blooms.splice(i, 1)
          continue
        }

        // Fast initial spread into paper fibers, then slow dry-out fade
        const spread = 1 - Math.pow(1 - t, 3.2)
        const fade = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.45)
        const radius = 5 + b.maxRadius * spread
        const rgb = b.variant === 'plum' ? '197, 100, 115' : '61, 104, 150'
        const edgeRgb = b.variant === 'plum' ? '168, 72, 88' : '46, 82, 122'

        // 1. Soft outer paper-seep wash
        const washGrad = ctx.createRadialGradient(b.x, b.y, radius * 0.08, b.x, b.y, radius * 1.15)
        washGrad.addColorStop(0, `rgba(${rgb}, ${(0.22 * fade).toFixed(3)})`)
        washGrad.addColorStop(0.55, `rgba(${rgb}, ${(0.14 * fade).toFixed(3)})`)
        washGrad.addColorStop(0.84, `rgba(${edgeRgb}, ${(0.085 * fade).toFixed(3)})`)
        washGrad.addColorStop(1, `rgba(${rgb}, 0)`)

        drawOrganicBlob(b.x, b.y, radius, b.rotation, b.lobes)
        ctx.fillStyle = washGrad
        ctx.fill()

        // 2. Watercolor coffee-ring edge (pigment settles at the wet perimeter)
        drawOrganicBlob(b.x, b.y, radius * 0.94, b.rotation + 0.12, b.lobes)
        ctx.strokeStyle = `rgba(${edgeRgb}, ${(0.22 * fade).toFixed(3)})`
        ctx.lineWidth = 1.2 + (1 - spread) * 0.8
        ctx.stroke()

        // 3. Inner darker core blotch that stays compact
        const coreR = Math.max(3, radius * 0.42)
        drawOrganicBlob(b.x, b.y, coreR, b.rotation - 0.4, b.lobes)
        ctx.fillStyle = `rgba(${edgeRgb}, ${(0.1 * fade).toFixed(3)})`
        ctx.fill()

        // 4. Tiny ink spatter droplets around the main bloom
        for (const sat of b.satellites) {
          const d = sat.dist + (sat.maxDist - sat.dist) * spread
          const sx = b.x + Math.cos(sat.angle) * d
          const sy = b.y + Math.sin(sat.angle) * d
          const sr = sat.radius * (0.65 + spread * 0.45)
          ctx.beginPath()
          ctx.ellipse(sx, sy, sr * sat.stretch, sr, sat.angle, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${edgeRgb}, ${(0.18 * fade).toFixed(3)})`
          ctx.fill()
        }
      }

      if (blooms.length > 0) {
        rafId = window.requestAnimationFrame(render)
      } else {
        rafId = 0
      }
    }

    const startLoop = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    let downX = 0
    let downY = 0
    let downTime = 0

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return
      }
      downX = event.clientX
      downY = event.clientY
      downTime = performance.now()
    }

    const handlePointerUp = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return
      }
      const moved = Math.hypot(event.clientX - downX, event.clientY - downY)
      if (moved > 8 || performance.now() - downTime > 380) {
        return
      }
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
        return
      }

      const target = event.target
      if (
        !(target instanceof Element) ||
        !target.closest('.public-shell') ||
        target.closest(INTERACTIVE_SELECTOR)
      ) {
        return
      }

      const seed = seedCounter++
      const lobeCount = 10
      const lobes: number[] = []
      for (let i = 0; i < lobeCount; i += 1) {
        const wave =
          Math.sin(seed * 2.13 + i * 1.9) * 0.14 +
          Math.cos(seed * 1.17 + i * 3.1) * 0.08
        lobes.push(0.92 + wave)
      }

      const satCount = 3 + (seed % 3)
      const satellites: InkParticle[] = []
      for (let i = 0; i < satCount; i += 1) {
        const baseRadius = 26 + (seed % 3) * 7
        satellites.push({
          angle: ((seed * 1.7 + i * 2.1) % (Math.PI * 2)),
          dist: 6 + i * 3,
          maxDist: baseRadius * (1.05 + (i % 3) * 0.18),
          radius: 1.8 + ((seed + i) % 3) * 0.9,
          stretch: 1.15 + ((seed + i) % 2) * 0.35,
        })
      }

      if (blooms.length >= MAX_ACTIVE_BLOOMS) {
        blooms.shift()
      }
      blooms.push({
        x: event.clientX,
        y: event.clientY,
        startTime: performance.now(),
        duration: BLOOM_DURATION_MS,
        maxRadius: 28 + (seed % 3) * 8,
        variant: seed % 3 === 0 ? 'ink' : 'plum',
        rotation: (seed * 0.87) % (Math.PI * 2),
        lobes,
        satellites,
      })
      startLoop()
    }

    resize()
    window.addEventListener('resize', resize)
    document.addEventListener('pointerdown', handlePointerDown, { passive: true })
    document.addEventListener('pointerup', handlePointerUp, { passive: true })

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId)
      }
      window.removeEventListener('resize', resize)
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('pointerup', handlePointerUp)
    }
  }, [enabled])

  if (!enabled) {
    return null
  }

  return (
    <canvas
      aria-hidden="true"
      className="ink-bloom-canvas"
      ref={canvasRef}
    />
  )
}
