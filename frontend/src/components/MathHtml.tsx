import katex from 'katex'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { API_BASE_URL } from '../api/config.ts'
import type { PostEmbedBlock } from '../features/content/embedTypes.ts'
import { CodeEmbedFrame } from './CodeEmbedFrame.tsx'

export type ProseHeading = {
  id: string
  text: string
  level: 2 | 3
}

type EmbedSlotMount = {
  key: string
  element: HTMLElement
  slotId: string
}

type MathHtmlProps = {
  className: string
  html: string
  embeds?: PostEmbedBlock[]
  onHeadingsReady?: (headings: ProseHeading[]) => void
  enhanceCodeBlocks?: boolean
}

export function MathHtml({
  className,
  html,
  embeds,
  onHeadingsReady,
  enhanceCodeBlocks = false,
}: MathHtmlProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onHeadingsReadyRef = useRef(onHeadingsReady)
  const [slotState, setSlotState] = useState<{
    html: string
    slots: EmbedSlotMount[]
  }>({ html: '', slots: [] })

  const embedByKey = useMemo(
    () => new Map((embeds ?? []).map((item) => [item.key, item])),
    [embeds],
  )

  useEffect(() => {
    onHeadingsReadyRef.current = onHeadingsReady
  }, [onHeadingsReady])

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    const template = document.createElement('template')
    template.innerHTML = html
    const fragment = template.content

    fragment
      .querySelectorAll<HTMLImageElement>('img[src^="/api/"], img[src^="api/"]')
      .forEach((node) => {
        node.src = apiResourceUrl(node.getAttribute('src') ?? '')
      })

    container.replaceChildren(fragment.cloneNode(true))

    container.querySelectorAll<HTMLElement>('.math').forEach((node) => {
      const source = node.textContent ?? ''
      if (!source.trim()) {
        return
      }

      try {
        katex.render(source, node, {
          displayMode: node.classList.contains('block'),
          output: 'html',
          throwOnError: false,
        })
      } catch {
        node.textContent = source
      }
    })

    const headings: ProseHeading[] = []
    const usedIds = new Set<string>()
    container.querySelectorAll<HTMLHeadingElement>('h2, h3').forEach((node, index) => {
      const text = node.textContent?.trim() ?? ''
      if (!text) {
        return
      }
      const baseId = slugifyHeading(text) || `section-${index + 1}`
      let candidate = node.id?.trim() || baseId
      let suffix = 2
      while (usedIds.has(candidate)) {
        candidate = `${baseId}-${suffix}`
        suffix += 1
      }
      usedIds.add(candidate)
      node.id = candidate
      headings.push({
        id: candidate,
        text,
        level: node.tagName === 'H2' ? 2 : 3,
      })
    })
    onHeadingsReadyRef.current?.(headings)

    const cleanups: Array<() => void> = []

    // Hand-brushed seeded cinnabar strokes for prose blockquotes & inline links
    container.querySelectorAll<HTMLElement>('blockquote').forEach((quote, index) => {
      const seed = hashProseSeed(`${quote.textContent?.slice(0, 48) ?? ''}-${index}`)
      quote.dataset.inkSeed = String(seed)
      quote.style.setProperty('--prose-quote-brush', `url("${buildQuoteBrushDataUri(seed)}")`)
    })

    container.querySelectorAll<HTMLAnchorElement>('a').forEach((link, index) => {
      if (link.closest('pre, code')) {
        return
      }
      const text = link.textContent?.trim() ?? ''
      if (!text) {
        return
      }
      const seed = hashProseSeed(`${text.slice(0, 36)}-${link.getAttribute('href') ?? ''}-${index}`)
      link.dataset.inkUnderline = String(seed)
      link.style.setProperty('--prose-link-brush', `url("${buildLinkBrushDataUri(seed)}")`)
    })

    if (enhanceCodeBlocks) {
      container.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
        if (pre.parentElement?.classList.contains('prose-code-block')) {
          return
        }
        const wrapper = document.createElement('div')
        wrapper.className = 'prose-code-block'
        const codeNode = pre.querySelector('code')
        const languageMatch = codeNode?.className.match(/language-([\w-]+)/i)
        const language = languageMatch?.[1] ?? 'code'

        const toolbar = document.createElement('div')
        toolbar.className = 'prose-code-block__bar'

        const langLabel = document.createElement('span')
        langLabel.className = 'prose-code-block__lang'
        langLabel.textContent = language

        const copyBtn = document.createElement('button')
        copyBtn.type = 'button'
        copyBtn.className = 'prose-code-block__copy'
        copyBtn.textContent = '复制'

        const seal = document.createElement('span')
        seal.className = 'prose-code-block__seal'
        seal.setAttribute('aria-hidden', 'true')
        seal.textContent = '录'

        let timer = 0
        const handleCopy = async () => {
          const codeText = codeNode?.textContent ?? pre.textContent ?? ''
          try {
            await navigator.clipboard.writeText(codeText)
            copyBtn.textContent = '已复制'
            copyBtn.dataset.copied = 'true'
            wrapper.dataset.sealed = 'true'
          } catch {
            copyBtn.textContent = '复制失败'
          }
          window.clearTimeout(timer)
          timer = window.setTimeout(() => {
            copyBtn.textContent = '复制'
            delete copyBtn.dataset.copied
            delete wrapper.dataset.sealed
          }, 1800)
        }
        copyBtn.addEventListener('click', handleCopy)
        cleanups.push(() => {
          window.clearTimeout(timer)
          copyBtn.removeEventListener('click', handleCopy)
        })

        toolbar.append(langLabel, copyBtn)
        pre.parentNode?.insertBefore(wrapper, pre)
        wrapper.append(toolbar, pre, seal)
      })
    }

    const nextSlots: EmbedSlotMount[] = []
    container
      .querySelectorAll<HTMLElement>('.post-embed-slot[data-embed-key]')
      .forEach((element, index) => {
        const key = element.dataset.embedKey?.trim() ?? ''
        if (!key) {
          return
        }
        element.replaceChildren()
        nextSlots.push({
          key,
          element,
          slotId: `${key}-${index}`,
        })
      })
    setSlotState({ html, slots: nextSlots })

    return () => {
      cleanups.forEach((cleanup) => cleanup())
      setSlotState({ html: '', slots: [] })
      stopLoadingEmbeddedResources(container)
      container.replaceChildren()
    }
  }, [enhanceCodeBlocks, html])

  const activeSlots = slotState.html === html ? slotState.slots : []

  return (
    <>
      <div
        className={className}
        ref={containerRef}
      />
      {activeSlots.map((slot) => {
        const block = embedByKey.get(slot.key)
        return createPortal(
          block ? (
            <CodeEmbedFrame
              chrome={block.chrome}
              payload={block}
              title={block.title}
              variant="embed"
            />
          ) : (
            <div className="code-embed-missing" role="status">
              未找到代码组件：{slot.key}
            </div>
          ),
          slot.element,
          slot.slotId,
        )
      })}
    </>
  )
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48)
}

function stopLoadingEmbeddedResources(container: HTMLElement): void {
  container
    .querySelectorAll<HTMLImageElement | HTMLIFrameElement>('img, iframe')
    .forEach((node) => {
      node.removeAttribute('srcset')
      node.removeAttribute('src')
    })

  container
    .querySelectorAll<HTMLMediaElement>('video, audio')
    .forEach((node) => {
      node.pause()
      node.removeAttribute('src')
      node.querySelectorAll<HTMLSourceElement>('source').forEach((source) => {
        source.removeAttribute('src')
      })
      node.load()
    })
}

function apiResourceUrl(path: string): string {
  const apiBase = API_BASE_URL.replace(/\/$/, '')
  if (path.startsWith('/api/')) {
    return `${apiBase}${path.slice('/api'.length)}`
  }
  if (path.startsWith('api/')) {
    return `${apiBase}/${path.slice('api/'.length)}`
  }
  return path
}

function hashProseSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % 997 + 1
}

function seededWave(seed: number, step: number, amp: number): number {
  return Math.sin(seed * 1.73 + step * 2.11) * amp
}

function buildQuoteBrushDataUri(seed: number): string {
  const x0 = (3.4 + seededWave(seed, 1, 0.7)).toFixed(2)
  const x1 = (3.6 + seededWave(seed, 2, 1.1)).toFixed(2)
  const x2 = (3.3 + seededWave(seed, 3, 1.0)).toFixed(2)
  const x3 = (3.5 + seededWave(seed, 4, 0.8)).toFixed(2)
  const dry1 = (4.3 + seededWave(seed, 5, 0.8)).toFixed(2)
  const dry2 = (2.8 + seededWave(seed, 6, 0.8)).toFixed(2)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 100' preserveAspectRatio='none'><path d='M${x0} 2 C${x1} 26, ${x2} 62, ${x3} 98' fill='none' stroke='#c56473' stroke-width='2.6' stroke-linecap='round' stroke-opacity='0.64'/><path d='M${dry1} 8 C${dry2} 38, ${x1} 68, ${dry1} 91' fill='none' stroke='#a64953' stroke-width='1.05' stroke-linecap='round' stroke-opacity='0.34'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function buildLinkBrushDataUri(seed: number): string {
  const y0 = (6.2 + seededWave(seed, 1, 0.9)).toFixed(2)
  const y1 = (5.4 + seededWave(seed, 2, 1.4)).toFixed(2)
  const y2 = (6.6 + seededWave(seed, 3, 1.3)).toFixed(2)
  const y3 = (5.8 + seededWave(seed, 4, 0.9)).toFixed(2)
  const d1 = (7.2 + seededWave(seed, 5, 0.8)).toFixed(2)
  const d2 = (4.8 + seededWave(seed, 6, 0.9)).toFixed(2)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 10' preserveAspectRatio='none'><path d='M2 ${y0} C 36 ${y1}, 82 ${y2}, 118 ${y3}' fill='none' stroke='#c56473' stroke-width='2.9' stroke-linecap='round' stroke-opacity='0.34'/><path d='M6 ${d1} C 42 ${d2}, 86 ${y0}, 114 ${d1}' fill='none' stroke='#b55262' stroke-width='1.15' stroke-linecap='round' stroke-opacity='0.24'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
