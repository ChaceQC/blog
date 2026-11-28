import { type PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react'

/**
 * Observes descendants matching `[data-reveal]` inside the returned container ref,
 * adding `.is-revealed` once they intersect the viewport. Supports dynamic lists
 * (e.g. async query results) via MutationObserver and respects reduced motion.
 */
export function useScrollReveal<T extends HTMLElement = HTMLDivElement>(
  deps: readonly unknown[] = [],
) {
  const containerRef = useRef<T | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const revealImmediately = (node: Element) => {
      node.classList.add('is-revealed')
    }

    const targets = Array.from(container.querySelectorAll('[data-reveal]'))
    if (targets.length === 0) {
      return
    }

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      targets.forEach(revealImmediately)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed')
            observer.unobserve(entry.target)
          }
        }
      },
      {
        rootMargin: '0px 0px -2% 0px',
        threshold: 0.01,
      },
    )

    for (const target of targets) {
      if (!target.classList.contains('is-revealed')) {
        observer.observe(target)
      }
    }

    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return containerRef
}

/**
 * Updates CSS custom properties `--spot-x` and `--spot-y` on a card element
 * for subtle pointer-following paper spotlight hover feedback.
 */
export function handleSpotlightMove(event: ReactPointerEvent<HTMLElement>) {
  if (event.pointerType === 'touch') {
    return
  }
  const target = event.currentTarget
  const rect = target.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  target.style.setProperty('--spot-x', `${x.toFixed(1)}px`)
  target.style.setProperty('--spot-y', `${y.toFixed(1)}px`)
}

/**
 * Updates CSS custom properties `--wet-x` and `--wet-y` on a matte paper cover
 * container so hover gently wets and reveals color around the pointer.
 */
export function handlePaperWetMove(event: ReactPointerEvent<HTMLElement>) {
  if (event.pointerType === 'touch') {
    return
  }
  const target = event.currentTarget
  const rect = target.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  target.style.setProperty('--wet-x', `${x.toFixed(1)}px`)
  target.style.setProperty('--wet-y', `${y.toFixed(1)}px`)
}
