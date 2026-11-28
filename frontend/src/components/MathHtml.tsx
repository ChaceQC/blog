import katex from 'katex'
import { useEffect, useLayoutEffect, useRef } from 'react'

import { API_BASE_URL } from '../api/config.ts'

export type ProseHeading = {
  id: string
  text: string
  level: 2 | 3
}

type MathHtmlProps = {
  className: string
  html: string
  onHeadingsReady?: (headings: ProseHeading[]) => void
  enhanceCodeBlocks?: boolean
}

export function MathHtml({
  className,
  html,
  onHeadingsReady,
  enhanceCodeBlocks = false,
}: MathHtmlProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onHeadingsReadyRef = useRef(onHeadingsReady)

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

        let timer = 0
        const handleCopy = async () => {
          const codeText = codeNode?.textContent ?? pre.textContent ?? ''
          try {
            await navigator.clipboard.writeText(codeText)
            copyBtn.textContent = '已复制'
            copyBtn.dataset.copied = 'true'
          } catch {
            copyBtn.textContent = '复制失败'
          }
          window.clearTimeout(timer)
          timer = window.setTimeout(() => {
            copyBtn.textContent = '复制'
            delete copyBtn.dataset.copied
          }, 1800)
        }
        copyBtn.addEventListener('click', handleCopy)
        cleanups.push(() => {
          window.clearTimeout(timer)
          copyBtn.removeEventListener('click', handleCopy)
        })

        toolbar.append(langLabel, copyBtn)
        pre.parentNode?.insertBefore(wrapper, pre)
        wrapper.append(toolbar, pre)
      })
    }

    return () => {
      cleanups.forEach((cleanup) => cleanup())
      stopLoadingEmbeddedResources(container)
      container.replaceChildren()
    }
  }, [enhanceCodeBlocks, html])

  return (
    <div
      className={className}
      ref={containerRef}
    />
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
