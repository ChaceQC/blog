import { useEffect, useRef } from 'react'

type RainDrop = {
  x: number
  y: number
  len: number
  speed: number
  vx: number
  opacity: number
  width: number
  tint: 'ink' | 'plum'
}

type PaperRipple = {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  tint: 'ink' | 'plum'
}

type PaperRainCanvasProps = {
  enabled: boolean
  mode: 'home' | 'subtle'
}

export function PaperRainCanvas({ enabled, mode }: PaperRainCanvasProps) {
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
    let lastTime = performance.now()
    let isHidden = document.hidden

    const pointer = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
    }

    const drops: RainDrop[] = []
    const ripples: PaperRipple[] = []

    const targetDropCount = () => {
      const areaFactor = Math.max(0.7, Math.min(1.45, (width * height) / (1440 * 900)))
      const base = mode === 'home' ? 76 : 32
      return Math.round(base * areaFactor)
    }

    const createDrop = (spawnAnywhere: boolean): RainDrop => {
      const isPlum = Math.random() < 0.28
      const len = mode === 'home' ? 38 + Math.random() * 68 : 26 + Math.random() * 44
      const speed = 155 + Math.random() * 175
      return {
        x: Math.random() * (width + 220) - 90,
        y: spawnAnywhere ? Math.random() * height : -len - Math.random() * 140,
        len,
        speed,
        vx: -speed * 0.25,
        opacity:
          mode === 'home'
            ? (isPlum ? 0.14 : 0.16) + Math.random() * 0.11
            : (isPlum ? 0.08 : 0.095) + Math.random() * 0.06,
        width: 0.95 + Math.random() * 0.65,
        tint: isPlum ? 'plum' : 'ink',
      }
    }

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const count = targetDropCount()
      while (drops.length < count) {
        drops.push(createDrop(true))
      }
      if (drops.length > count) {
        drops.length = count
      }
    }

    const spawnRipple = (x: number, y: number, tint: 'ink' | 'plum', maxRadius?: number) => {
      if (ripples.length > 18) {
        ripples.shift()
      }
      ripples.push({
        x,
        y,
        radius: 3,
        maxRadius: maxRadius ?? (mode === 'home' ? 24 + Math.random() * 26 : 16 + Math.random() * 18),
        alpha: mode === 'home' ? 0.22 : 0.12,
        tint,
      })
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        return
      }
      const nextX = event.clientX
      const nextY = event.clientY
      if (pointer.active) {
        pointer.vx = Math.max(-40, Math.min(40, (nextX - pointer.x) * 0.28))
        pointer.vy = Math.max(-40, Math.min(40, (nextY - pointer.y) * 0.28))
      }
      pointer.x = nextX
      pointer.y = nextY
      pointer.active = true
    }

    const handlePointerLeave = () => {
      pointer.active = false
      pointer.vx = 0
      pointer.vy = 0
    }

    const handleVisibility = () => {
      isHidden = document.hidden
      if (!isHidden) {
        lastTime = performance.now()
      }
    }

    resize()

    // Seed a couple of quiet condensation rings so the atmosphere is felt immediately
    if (mode === 'home') {
      spawnRipple(width * 0.24, height * 0.86, 'plum', 28)
      spawnRipple(width * 0.76, height * 0.82, 'ink', 32)
    }

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick)
      if (isHidden) {
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now

      ctx.clearRect(0, 0, width, height)

      pointer.vx *= 0.88
      pointer.vy *= 0.88

      ctx.lineCap = 'round'
      for (let i = 0; i < drops.length; i += 1) {
        const drop = drops[i]
        let deflectX = 0
        if (pointer.active) {
          const dx = drop.x - pointer.x
          const dy = drop.y - pointer.y
          const distSq = dx * dx + dy * dy
          const influenceRadius = 170
          if (distSq < influenceRadius * influenceRadius && distSq > 4) {
            const dist = Math.sqrt(distSq)
            const falloff = 1 - dist / influenceRadius
            deflectX = (dx / dist) * falloff * 78 + pointer.vx * falloff * 2.1
          }
        }

        drop.x += (drop.vx + deflectX) * dt
        drop.y += drop.speed * dt

        if (drop.y - drop.len > height + 20 || drop.x < -140 || drop.x > width + 140) {
          if (drop.y > height - 40 && Math.random() < (mode === 'home' ? 0.34 : 0.14)) {
            spawnRipple(
              Math.max(28, Math.min(width - 28, drop.x)),
              height - 18 - Math.random() * 96,
              drop.tint,
            )
          }
          drops[i] = createDrop(false)
          continue
        }

        const tailX = drop.x - (drop.vx + deflectX * 0.35) * (drop.len / drop.speed)
        const tailY = drop.y - drop.len

        const grad = ctx.createLinearGradient(tailX, tailY, drop.x, drop.y)
        if (drop.tint === 'plum') {
          grad.addColorStop(0, 'rgba(197, 100, 115, 0)')
          grad.addColorStop(0.7, `rgba(197, 100, 115, ${(drop.opacity * 0.65).toFixed(3)})`)
          grad.addColorStop(1, `rgba(197, 100, 115, ${drop.opacity.toFixed(3)})`)
        } else {
          grad.addColorStop(0, 'rgba(61, 104, 150, 0)')
          grad.addColorStop(0.7, `rgba(61, 104, 150, ${(drop.opacity * 0.65).toFixed(3)})`)
          grad.addColorStop(1, `rgba(61, 104, 150, ${drop.opacity.toFixed(3)})`)
        }

        ctx.strokeStyle = grad
        ctx.lineWidth = drop.width
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(drop.x, drop.y)
        ctx.stroke()
      }

      // Soft ink-water condensation rings near the lower paper margin
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const r = ripples[i]
        r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 2.2) + dt * 7
        r.alpha *= Math.pow(0.28, dt)
        if (r.alpha < 0.005 || r.radius >= r.maxRadius) {
          ripples.splice(i, 1)
          continue
        }
        ctx.strokeStyle =
          r.tint === 'plum'
            ? `rgba(197, 100, 115, ${r.alpha.toFixed(3)})`
            : `rgba(61, 104, 150, ${r.alpha.toFixed(3)})`
        ctx.lineWidth = 1.05
        ctx.beginPath()
        ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.42, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('pointerleave', handlePointerLeave)
    document.addEventListener('visibilitychange', handleVisibility)
    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerleave', handlePointerLeave)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [enabled, mode])

  if (!enabled) {
    return null
  }

  return (
    <canvas
      aria-hidden="true"
      className={
        mode === 'home'
          ? 'paper-rain-canvas paper-rain-canvas--home'
          : 'paper-rain-canvas paper-rain-canvas--subtle'
      }
      ref={canvasRef}
    />
  )
}
