import { useEffect, useRef, useState } from 'react'

type BrushVariant = 'brush' | 'code'
type LayerMode = 'document' | 'fixed'

type RawHighlightRect = {
  bottom: number
  height: number
  left: number
  right: number
  top: number
  variant: BrushVariant
  width: number
}

type BrushRect = {
  height: number
  id: string
  left: number
  rotate: number
  seed: number
  top: number
  variant: BrushVariant
  width: number
}

type SelectionSnapshot = {
  mode: LayerMode
  rects: BrushRect[]
}

type BrushGeometry = {
  basePath: string
  dryDarkPath: string
  dryLightPath: string
  endBlob: { cx: number; cy: number; rx: number; ry: number }
  overlayPath: string
  startBlob: { cx: number; cy: number; rx: number; ry: number }
}

const FORM_SELECTOR = 'input, textarea, select, [contenteditable="true"]'
const BRUSH_ROOT_SELECTOR = '.public-shell, .post-prose, .content-preview'
const CODE_SELECTOR = 'pre, code, .prose-code-block'
const FIXED_CONTAINER_SELECTOR =
  '.site-header, .post-detail-actions, .post-toc-sheet-overlay, .taxonomy-modal-overlay, .admin-modal-overlay, .post-cover-lightbox'
const BRUSH_EXCLUDE_SELECTOR = [
  '.sr-only',
  '[aria-hidden="true"]',
  '.brand-mark',
  '.icon-button',
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
].join(',')

const MAX_RAW_RECTS = 80
const MAX_MERGED_RECTS = 44
const MIN_LINE_GAP = 2.5
const SVG_PAD_X = 8
const SVG_PAD_Y = 6

function isFormSelection() {
  const activeElement = document.activeElement
  return activeElement instanceof HTMLElement && activeElement.closest(FORM_SELECTOR)
}

function isBrushableTextNode(node: Node) {
  if (!node.isConnected || !node.textContent?.trim() || !(node.parentElement instanceof HTMLElement)) {
    return false
  }

  if (node.parentElement.closest(BRUSH_EXCLUDE_SELECTOR)) {
    return false
  }

  return Boolean(node.parentElement.closest(BRUSH_ROOT_SELECTOR))
}

function isInsideNestedScrollOrFixed(element: HTMLElement | null): boolean {
  if (!element) {
    return false
  }
  if (element.closest(FIXED_CONTAINER_SELECTOR)) {
    return true
  }
  let current: HTMLElement | null = element
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current)
    if (style.position === 'fixed' || style.position === 'sticky') {
      return true
    }
    const overflowY = style.overflowY
    const overflowX = style.overflowX
    const scrollableY =
      (overflowY === 'auto' || overflowY === 'scroll') &&
      current.scrollHeight > current.clientHeight + 2
    const scrollableX =
      (overflowX === 'auto' || overflowX === 'scroll') &&
      current.scrollWidth > current.clientWidth + 2
    if (scrollableY || scrollableX) {
      return true
    }
    current = current.parentElement
  }
  return false
}

function doesRangeIntersectNode(range: Range, node: Node) {
  try {
    return range.intersectsNode(node)
  } catch {
    return false
  }
}

function getTextNodesInRange(range: Range) {
  const root = range.commonAncestorContainer
  if (!root.isConnected) {
    return []
  }
  if (root.nodeType === Node.TEXT_NODE) {
    return isBrushableTextNode(root) ? [root as Text] : []
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  let node = walker.nextNode()
  while (node) {
    if (isBrushableTextNode(node) && doesRangeIntersectNode(range, node)) {
      textNodes.push(node as Text)
    }
    node = walker.nextNode()
  }

  return textNodes
}

function mergeLineRects(rects: RawHighlightRect[]): RawHighlightRect[] {
  if (rects.length <= 1) {
    return rects
  }

  const sorted = [...rects].sort((left, right) => {
    const lineDelta = left.top - right.top
    if (Math.abs(lineDelta) > Math.min(left.height, right.height) * 0.45) {
      return lineDelta
    }
    return left.left - right.left
  })

  const merged: RawHighlightRect[] = []
  for (const rect of sorted) {
    const previous = merged[merged.length - 1]
    if (!previous) {
      merged.push({ ...rect })
      continue
    }

    const minHeight = Math.min(previous.height, rect.height)
    const verticalOverlap =
      Math.min(previous.bottom, rect.bottom) - Math.max(previous.top, rect.top)
    const sameVisualLine =
      verticalOverlap > minHeight * 0.35 ||
      Math.abs(previous.top - rect.top) <= minHeight * 0.35
    const horizontalGap = rect.left - previous.right
    const closeHorizontally = horizontalGap <= Math.max(18, minHeight * 0.75)

    if (sameVisualLine && previous.variant === rect.variant && closeHorizontally) {
      const nextTop = Math.min(previous.top, rect.top)
      const nextBottom = Math.max(previous.bottom, rect.bottom)
      const nextLeft = Math.min(previous.left, rect.left)
      const nextRight = Math.max(previous.right, rect.right)
      previous.top = nextTop
      previous.bottom = nextBottom
      previous.left = nextLeft
      previous.right = nextRight
      previous.width = nextRight - nextLeft
      previous.height = nextBottom - nextTop
      continue
    }

    merged.push({ ...rect })
  }

  return merged
}

function toBrushRects(mergedRects: RawHighlightRect[]): BrushRect[] {
  const padded = mergedRects.map((rect, index) => {
    const isCode = rect.variant === 'code'
    const padX = isCode ? 3 : Math.min(8, Math.max(4, Math.round(rect.height * 0.18)))
    const padY = isCode ? 1 : Math.min(3.2, Math.max(1.6, rect.height * 0.085))
    const anglePattern = [-0.32, 0.24, -0.18, 0.3]

    return {
      bottom: rect.bottom + padY,
      index,
      left: rect.left - padX,
      right: rect.right + padX,
      rotate: isCode ? 0 : anglePattern[index % anglePattern.length],
      seed: index + 1,
      top: rect.top - padY,
      variant: rect.variant,
    }
  })

  // Prevent adjacent lines from overlapping and darkening under multiply blend mode.
  for (let index = 1; index < padded.length; index += 1) {
    const prev = padded[index - 1]
    const curr = padded[index]
    const horizontalOverlap =
      Math.min(prev.right, curr.right) - Math.max(prev.left, curr.left)
    if (horizontalOverlap <= 0) {
      continue
    }
    const overlapY = prev.bottom - curr.top + MIN_LINE_GAP
    if (overlapY > 0) {
      const trim = overlapY / 2
      const prevHeight = prev.bottom - prev.top
      const currHeight = curr.bottom - curr.top
      const safePrevTrim = Math.min(trim, Math.max(0, prevHeight - 12))
      const safeCurrTrim = Math.min(trim, Math.max(0, currHeight - 12))
      prev.bottom -= safePrevTrim
      curr.top += safeCurrTrim
    }
  }

  return padded.map((rect) => ({
    height: Math.max(10, Math.round(rect.bottom - rect.top)),
    id: `selection-line-${rect.index}`,
    left: Math.round(rect.left),
    rotate: rect.rotate,
    seed: rect.seed,
    top: Math.round(rect.top),
    variant: rect.variant,
    width: Math.max(8, Math.round(rect.right - rect.left)),
  }))
}

function getSelectionSnapshot(): SelectionSnapshot | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0 || isFormSelection()) {
    return { mode: 'document', rects: [] }
  }

  const range = selection.getRangeAt(0)
  if (!range.startContainer.isConnected || !range.endContainer.isConnected) {
    return { mode: 'document', rects: [] }
  }

  const selectedText = selection.toString().trim()
  if (!selectedText) {
    return { mode: 'document', rects: [] }
  }

  const textNodes = getTextNodesInRange(range)
  if (textNodes.length === 0) {
    return { mode: 'document', rects: [] }
  }

  const useFixedLayer = textNodes.some((node) =>
    isInsideNestedScrollOrFixed(node.parentElement),
  )
  const offsetX = useFixedLayer ? 0 : window.scrollX
  const offsetY = useFixedLayer ? 0 : window.scrollY

  const rawRects: RawHighlightRect[] = []

  for (const textNode of textNodes) {
    const textRange = document.createRange()
    const startOffset = range.startContainer === textNode ? range.startOffset : 0
    const endOffset = range.endContainer === textNode ? range.endOffset : textNode.length
    if (startOffset >= endOffset) {
      continue
    }
    textRange.setStart(textNode, startOffset)
    textRange.setEnd(textNode, endOffset)
    const variant: BrushVariant = textNode.parentElement?.closest(CODE_SELECTOR)
      ? 'code'
      : 'brush'

    for (const rect of Array.from(textRange.getClientRects())) {
      if (rect.width <= 2 || rect.height <= 2) {
        continue
      }
      rawRects.push({
        bottom: rect.bottom + offsetY,
        height: rect.height,
        left: rect.left + offsetX,
        right: rect.right + offsetX,
        top: rect.top + offsetY,
        variant,
        width: rect.width,
      })
      if (rawRects.length > MAX_RAW_RECTS) {
        return null
      }
    }
  }

  const merged = mergeLineRects(rawRects)
  if (merged.length > MAX_MERGED_RECTS) {
    return null
  }

  return {
    mode: useFixedLayer ? 'fixed' : 'document',
    rects: toBrushRects(merged),
  }
}

function areSnapshotsEqual(current: SelectionSnapshot, next: SelectionSnapshot) {
  return (
    current.mode === next.mode &&
    current.rects.length === next.rects.length &&
    current.rects.every((currentRect, index) => {
      const nextRect = next.rects[index]
      return (
        currentRect.height === nextRect.height &&
        currentRect.left === nextRect.left &&
        currentRect.top === nextRect.top &&
        currentRect.variant === nextRect.variant &&
        currentRect.width === nextRect.width
      )
    })
  )
}

function wave(seed: number, step: number, amp: number) {
  return Math.sin(seed * 2.17 + step * 1.63) * amp + Math.cos(seed * 0.91 + step * 2.71) * (amp * 0.45)
}

function buildOrganicBand(
  x0: number,
  y0: number,
  width: number,
  height: number,
  seed: number,
  wobble: number,
): string {
  const x1 = x0 + width
  const y1 = y0 + height
  const segments = Math.max(3, Math.min(9, Math.round(width / 62)))
  const leftSkewTop = Math.min(5, width * 0.08) * (seed % 2 === 0 ? 0.85 : 0.45)
  const leftSkewBottom = Math.min(5, width * 0.08) * (seed % 2 === 0 ? 0.25 : 0.95)
  const rightSkewTop = Math.min(5, width * 0.08) * (seed % 2 === 0 ? 0.35 : 0.8)
  const rightSkewBottom = Math.min(6, width * 0.09) * (seed % 2 === 0 ? 0.9 : 0.35)

  const topPoints: Array<[number, number]> = []
  const bottomPoints: Array<[number, number]> = []

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments
    const tx = x0 + leftSkewTop + (width - leftSkewTop - rightSkewTop) * t
    const bx = x0 + leftSkewBottom + (width - leftSkewBottom - rightSkewBottom) * t
    const edgeFactor = i === 0 || i === segments ? 0.35 : 1
    const ty = y0 + wave(seed, i + 1, wobble) * edgeFactor
    const by = y1 + wave(seed + 7, i + 2, wobble) * edgeFactor
    topPoints.push([tx, ty])
    bottomPoints.push([bx, by])
  }

  let d = `M ${topPoints[0][0].toFixed(1)} ${topPoints[0][1].toFixed(1)}`
  for (let i = 1; i < topPoints.length; i += 1) {
    const [px, py] = topPoints[i - 1]
    const [cx, cy] = topPoints[i]
    const mx = ((px + cx) / 2).toFixed(1)
    const my = ((py + cy) / 2).toFixed(1)
    d += ` Q ${px.toFixed(1)} ${py.toFixed(1)} ${mx} ${my}`
  }
  const [topEndX, topEndY] = topPoints[topPoints.length - 1]
  const [botEndX, botEndY] = bottomPoints[bottomPoints.length - 1]
  d += ` L ${topEndX.toFixed(1)} ${topEndY.toFixed(1)}`
  d += ` Q ${(x1 + 1.4).toFixed(1)} ${(y0 + height * 0.48 + wave(seed, 11, 1.2)).toFixed(1)} ${botEndX.toFixed(1)} ${botEndY.toFixed(1)}`

  for (let i = bottomPoints.length - 2; i >= 0; i -= 1) {
    const [px, py] = bottomPoints[i + 1]
    const [cx, cy] = bottomPoints[i]
    const mx = ((px + cx) / 2).toFixed(1)
    const my = ((py + cy) / 2).toFixed(1)
    d += ` Q ${px.toFixed(1)} ${py.toFixed(1)} ${mx} ${my}`
  }
  const [botStartX, botStartY] = bottomPoints[0]
  d += ` L ${botStartX.toFixed(1)} ${botStartY.toFixed(1)}`
  d += ` Q ${(x0 - 1.2).toFixed(1)} ${(y0 + height * 0.52 + wave(seed, 17, 1.2)).toFixed(1)} ${topPoints[0][0].toFixed(1)} ${topPoints[0][1].toFixed(1)} Z`

  return d
}

function buildDryBristle(
  x0: number,
  y: number,
  width: number,
  seed: number,
  amp: number,
): string {
  const x1 = x0 + width
  const c1x = x0 + width * 0.32
  const c1y = y + wave(seed, 3, amp)
  const c2x = x0 + width * 0.68
  const c2y = y + wave(seed + 4, 6, amp)
  return `M ${x0.toFixed(1)} ${(y + wave(seed, 1, amp * 0.5)).toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${x1.toFixed(1)} ${(y + wave(seed, 9, amp * 0.5)).toFixed(1)}`
}

function buildBrushGeometry(width: number, height: number, seed: number): BrushGeometry {
  const wobble = Math.min(2.1, Math.max(0.85, height * 0.048))
  const basePath = buildOrganicBand(SVG_PAD_X, SVG_PAD_Y, width, height, seed, wobble)

  const overlayInsetX = Math.min(10, width * 0.06)
  const overlayShiftY = (seed % 2 === 0 ? 1 : -1) * Math.min(1.6, height * 0.05)
  const overlayHeight = Math.max(8, height * 0.84)
  const overlayTop = SVG_PAD_Y + (height - overlayHeight) / 2 + overlayShiftY
  const overlayPath = buildOrganicBand(
    SVG_PAD_X + overlayInsetX * 0.7,
    overlayTop,
    Math.max(6, width - overlayInsetX * 1.3),
    overlayHeight,
    seed + 13,
    wobble * 0.9,
  )

  const bristleInset = Math.min(12, width * 0.07)
  const dryDarkPath = buildDryBristle(
    SVG_PAD_X + bristleInset,
    SVG_PAD_Y + height * (seed % 2 === 0 ? 0.68 : 0.34),
    Math.max(4, width - bristleInset * 2.1),
    seed + 5,
    Math.min(2.6, height * 0.08),
  )
  const dryLightPath = buildDryBristle(
    SVG_PAD_X + bristleInset * 1.4,
    SVG_PAD_Y + height * (seed % 2 === 0 ? 0.3 : 0.66),
    Math.max(4, width - bristleInset * 2.6),
    seed + 19,
    Math.min(2.2, height * 0.07),
  )

  const blobRx = Math.min(26, Math.max(8, width * 0.14))
  const blobRy = Math.max(4, height * 0.34)

  return {
    basePath,
    dryDarkPath,
    dryLightPath,
    endBlob: {
      cx: SVG_PAD_X + width - blobRx * 0.65,
      cy: SVG_PAD_Y + height * (seed % 2 === 0 ? 0.56 : 0.44),
      rx: blobRx * 0.95,
      ry: blobRy,
    },
    overlayPath,
    startBlob: {
      cx: SVG_PAD_X + blobRx * 0.65,
      cy: SVG_PAD_Y + height * (seed % 2 === 0 ? 0.44 : 0.56),
      rx: blobRx,
      ry: blobRy,
    },
  }
}

export function SelectionHighlight({ routeKey }: { routeKey?: string }) {
  const [snapshot, setSnapshot] = useState<SelectionSnapshot>({
    mode: 'document',
    rects: [],
  })
  const [isLeaving, setIsLeaving] = useState(false)
  const leaveTimerRef = useRef<number | null>(null)
  const snapshotRef = useRef(snapshot)

  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  useEffect(() => {
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) {
      selection.removeAllRanges()
    }
    const frame = window.requestAnimationFrame(() => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current)
        leaveTimerRef.current = null
      }
      setIsLeaving(false)
      setSnapshot((current) =>
        current.rects.length === 0 ? current : { mode: 'document', rects: [] },
      )
    })
    return () => window.cancelAnimationFrame(frame)
  }, [routeKey])

  useEffect(() => {
    let frame = 0

    const clearLeaveTimer = () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current)
        leaveTimerRef.current = null
      }
    }

    const applyUpdate = () => {
      const next = getSelectionSnapshot()
      if (next === null) {
        clearLeaveTimer()
        setIsLeaving(false)
        document.documentElement.classList.remove('selection-brush-enabled')
        setSnapshot((current) =>
          current.rects.length === 0 ? current : { mode: 'document', rects: [] },
        )
        return
      }

      document.documentElement.classList.add('selection-brush-enabled')

      if (next.rects.length === 0) {
        if (snapshotRef.current.rects.length > 0) {
          setIsLeaving(true)
          clearLeaveTimer()
          leaveTimerRef.current = window.setTimeout(() => {
            setSnapshot({ mode: 'document', rects: [] })
            setIsLeaving(false)
            leaveTimerRef.current = null
          }, 130)
        }
        return
      }

      clearLeaveTimer()
      setIsLeaving(false)
      setSnapshot((current) => (areSnapshotsEqual(current, next) ? current : next))
    }

    const scheduleUpdate = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(applyUpdate)
    }

    const handleScroll = (event: Event) => {
      const target = event.target
      // Document-anchored layer moves natively with window scroll with zero lag;
      // only resync when scrolling a nested container or when anchored to a fixed layer.
      if (
        snapshotRef.current.mode === 'document' &&
        (target === document || target === document.documentElement || target === window)
      ) {
        return
      }
      applyUpdate()
    }

    const handleDomChange = () => {
      if (snapshotRef.current.rects.length === 0) {
        return
      }
      const selection = window.getSelection()
      if (
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        !selection.getRangeAt(0).startContainer.isConnected ||
        !selection.getRangeAt(0).endContainer.isConnected
      ) {
        clearLeaveTimer()
        setIsLeaving(false)
        setSnapshot({ mode: 'document', rects: [] })
        return
      }
      scheduleUpdate()
    }

    const mutationObserver = new MutationObserver(handleDomChange)
    const rootNode = document.getElementById('root') ?? document.body
    mutationObserver.observe(rootNode, { childList: true, subtree: true })

    document.documentElement.classList.add('selection-brush-enabled')
    document.addEventListener('selectionchange', scheduleUpdate)
    document.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', scheduleUpdate)
    window.addEventListener('keyup', scheduleUpdate)
    window.addEventListener('pointerup', scheduleUpdate)
    window.addEventListener('touchend', scheduleUpdate)
    window.addEventListener('touchcancel', scheduleUpdate)
    window.addEventListener('popstate', handleDomChange)
    window.visualViewport?.addEventListener('scroll', scheduleUpdate)
    window.visualViewport?.addEventListener('resize', scheduleUpdate)

    scheduleUpdate()

    return () => {
      window.cancelAnimationFrame(frame)
      clearLeaveTimer()
      mutationObserver.disconnect()
      document.documentElement.classList.remove('selection-brush-enabled')
      document.removeEventListener('selectionchange', scheduleUpdate)
      document.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', scheduleUpdate)
      window.removeEventListener('keyup', scheduleUpdate)
      window.removeEventListener('pointerup', scheduleUpdate)
      window.removeEventListener('touchend', scheduleUpdate)
      window.removeEventListener('touchcancel', scheduleUpdate)
      window.removeEventListener('popstate', handleDomChange)
      window.visualViewport?.removeEventListener('scroll', scheduleUpdate)
      window.visualViewport?.removeEventListener('resize', scheduleUpdate)
    }
  }, [])

  const { mode, rects } = snapshot
  if (rects.length === 0) {
    return null
  }

  const layerClassName = [
    'selection-brush-layer',
    mode === 'fixed' ? 'selection-brush-layer--fixed' : 'selection-brush-layer--document',
    isLeaving ? 'selection-brush-layer--leaving' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={layerClassName} aria-hidden="true">
      <svg className="selection-brush-defs" width="0" height="0" focusable="false">
        <defs>
          <filter
            id="selection-watercolor-a"
            x="-10%"
            y="-28%"
            width="120%"
            height="156%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.016 0.13"
              numOctaves="3"
              seed="11"
              result="edgeNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="edgeNoise"
              scale="4.2"
              xChannelSelector="R"
              yChannelSelector="G"
              result="roughEdge"
            />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.065 0.19"
              numOctaves="3"
              seed="27"
              result="paperMottle"
            />
            <feColorMatrix
              type="matrix"
              in="paperMottle"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.58 0 0 0 0.56"
              result="mottleMask"
            />
            <feComposite in="roughEdge" in2="mottleMask" operator="in" />
          </filter>

          <filter
            id="selection-watercolor-b"
            x="-10%"
            y="-28%"
            width="120%"
            height="156%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.02 0.15"
              numOctaves="3"
              seed="43"
              result="edgeNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="edgeNoise"
              scale="4.4"
              xChannelSelector="R"
              yChannelSelector="G"
              result="roughEdge"
            />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.075 0.21"
              numOctaves="3"
              seed="61"
              result="paperMottle"
            />
            <feColorMatrix
              type="matrix"
              in="paperMottle"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.62 0 0 0 0.54"
              result="mottleMask"
            />
            <feComposite in="roughEdge" in2="mottleMask" operator="in" />
          </filter>

          <linearGradient id="selection-ink-grad-a" x1="0%" y1="12%" x2="100%" y2="88%">
            <stop offset="0%" stopColor="#b84f60" stopOpacity="0.34" />
            <stop offset="14%" stopColor="#c56473" stopOpacity="0.29" />
            <stop offset="38%" stopColor="#d47d8a" stopOpacity="0.21" />
            <stop offset="66%" stopColor="#c25d6d" stopOpacity="0.3" />
            <stop offset="89%" stopColor="#cb6b7a" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#b44d5e" stopOpacity="0.33" />
          </linearGradient>

          <linearGradient id="selection-ink-grad-b" x1="0%" y1="84%" x2="100%" y2="16%">
            <stop offset="0%" stopColor="#bd5767" stopOpacity="0.31" />
            <stop offset="22%" stopColor="#d27a87" stopOpacity="0.22" />
            <stop offset="52%" stopColor="#c56473" stopOpacity="0.31" />
            <stop offset="78%" stopColor="#d68390" stopOpacity="0.23" />
            <stop offset="100%" stopColor="#b95162" stopOpacity="0.34" />
          </linearGradient>

          <radialGradient id="selection-ink-pool" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#b95263" stopOpacity="0.22" />
            <stop offset="55%" stopColor="#c56473" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#c56473" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>

      {rects.map((rect, index) => {
        if (rect.variant === 'code') {
          return (
            <span
              className="selection-brush-stroke selection-brush-stroke--code"
              key={rect.id}
              style={{
                height: `${rect.height}px`,
                transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
                width: `${rect.width}px`,
                animationDelay: `${Math.min(index * 16, 80)}ms`,
              }}
            >
              <span className="selection-brush-stroke__ink" />
            </span>
          )
        }

        const svgWidth = rect.width + SVG_PAD_X * 2
        const svgHeight = rect.height + SVG_PAD_Y * 2
        const geometry = buildBrushGeometry(rect.width, rect.height, rect.seed)
        const isAlt = index % 2 === 1
        const filterId = isAlt ? 'url(#selection-watercolor-b)' : 'url(#selection-watercolor-a)'
        const gradId = isAlt ? 'url(#selection-ink-grad-b)' : 'url(#selection-ink-grad-a)'
        const dryStrokeWidth = Math.max(1.2, Math.min(2.6, rect.height * 0.068))

        return (
          <span
            className="selection-brush-stroke"
            key={rect.id}
            style={{
              height: `${svgHeight}px`,
              transform: `translate3d(${rect.left - SVG_PAD_X}px, ${rect.top - SVG_PAD_Y}px, 0) rotate(${rect.rotate}deg)`,
              width: `${svgWidth}px`,
              animationDelay: `${Math.min(index * 20, 100)}ms`,
            }}
          >
            <svg
              className="selection-brush-svg"
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            >
              <g filter={filterId}>
                <path
                  d={geometry.basePath}
                  fill={gradId}
                  stroke="#b55262"
                  strokeOpacity="0.16"
                  strokeWidth="1.15"
                />
                <path
                  d={geometry.overlayPath}
                  fill="#c56473"
                  fillOpacity="0.13"
                />
                <ellipse
                  cx={geometry.startBlob.cx}
                  cy={geometry.startBlob.cy}
                  rx={geometry.startBlob.rx}
                  ry={geometry.startBlob.ry}
                  fill="url(#selection-ink-pool)"
                />
                <ellipse
                  cx={geometry.endBlob.cx}
                  cy={geometry.endBlob.cy}
                  rx={geometry.endBlob.rx}
                  ry={geometry.endBlob.ry}
                  fill="url(#selection-ink-pool)"
                />
                <path
                  d={geometry.dryDarkPath}
                  fill="none"
                  stroke="#a84858"
                  strokeLinecap="round"
                  strokeOpacity="0.2"
                  strokeWidth={dryStrokeWidth}
                />
                <path
                  d={geometry.dryLightPath}
                  fill="none"
                  stroke="#fefefb"
                  strokeLinecap="round"
                  strokeOpacity="0.46"
                  strokeWidth={dryStrokeWidth * 1.15}
                />
              </g>
            </svg>
          </span>
        )
      })}
    </div>
  )
}
