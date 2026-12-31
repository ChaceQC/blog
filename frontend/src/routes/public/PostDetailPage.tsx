import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Eye,
  Heart,
  List,
  MessageCircle,
  PanelRightClose,
  X,
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'

import {
  ApiError,
  publicErrorMessage,
} from '../../api/client.ts'
import { CinnabarSeal } from '../../components/CinnabarSeal.tsx'
import { CodeEmbedFrame } from '../../components/CodeEmbedFrame.tsx'
import { MathHtml, type ProseHeading } from '../../components/MathHtml.tsx'
import { PublicArticleSkeleton } from '../../components/PublicSkeleton.tsx'
import { handlePaperWetMove } from '../../hooks/useMotion.ts'
import {
  getPublicPost,
  listPublicCategories,
  listPublicTags,
  recordPublicPostView,
  setPublicPostLike,
} from '../../features/posts/api.ts'
import {
  formatPostDate,
  formatPostWordCount,
  getReadingMinutes,
  postCoverUrl,
} from '../../features/posts/postMeta.ts'
import { PostComments } from '../../features/posts/PostComments.tsx'
import { getVisitorFingerprint } from '../../features/posts/visitorFingerprint.ts'
import { usePageSeo } from '../../features/seo/usePageSeo.ts'
import { siteSettings } from '../../features/settings/siteSettings.ts'
import type {
  PublicPostInteractionState,
  PublicPostListResponse,
} from '../../features/posts/types.ts'

type SlugInteractionState = {
  slug: string
  state: PublicPostInteractionState
}

export function PostDetailPage() {
  const { slug = '' } = useParams()
  const queryClient = useQueryClient()
  const [interactionState, setInteractionState] =
    useState<SlugInteractionState | null>(null)
  const [headingsState, setHeadingsState] = useState<{
    slug: string
    items: ProseHeading[]
  }>({ slug: '', items: [] })
  const [activeHeadingId, setActiveHeadingId] = useState<string>('')
  const [isTocHidden, setIsTocHidden] = useState(false)
  const [isTocCollapsed, setIsTocCollapsed] = useState(false)
  const [isMobileTocOpen, setIsMobileTocOpen] = useState(false)
  const [collapsedH2Ids, setCollapsedH2Ids] = useState<Set<string>>(() => new Set())
  const [isCoverExpanded, setIsCoverExpanded] = useState(false)
  const [showBackTop, setShowBackTop] = useState(false)
  const [readingProgress, setReadingProgress] = useState(0)
  const [finishedReadSlug, setFinishedReadSlug] = useState<string | null>(null)
  const [likeBurstKey, setLikeBurstKey] = useState(0)
  const recordedViewSlugRef = useRef<string | null>(null)
  const tocListRef = useRef<HTMLOListElement | null>(null)
  const [tocIndicator, setTocIndicator] = useState<{
    height: number
    opacity: number
    top: number
  }>({ height: 0, opacity: 0, top: 0 })
  const { data: post, error: postError, isError, isLoading } = useQuery({
    queryKey: ['public-post', slug],
    queryFn: ({ signal }) => getPublicPost(slug, { signal }),
    enabled: slug.length > 0,
  })
  const categoriesQuery = useQuery({
    queryKey: ['public-categories', 'archive'],
    queryFn: ({ signal }) => listPublicCategories({ limit: 100, signal }),
  })
  const tagsQuery = useQuery({
    queryKey: ['public-tags', 'archive'],
    queryFn: ({ signal }) => listPublicTags({ limit: 100, signal }),
  })
  const categorySlugByName = useMemo(
    () =>
      new Map(
        (categoriesQuery.data?.items ?? []).map((item) => [item.name, item.slug]),
      ),
    [categoriesQuery.data?.items],
  )
  const tagSlugByName = useMemo(
    () =>
      new Map(
        (tagsQuery.data?.items ?? []).map((item) => [item.name, item.slug]),
      ),
    [tagsQuery.data?.items],
  )
  const viewMutation = useMutation({
    mutationFn: async () => {
      const fingerprint = await getVisitorFingerprint()
      return recordPublicPostView(slug, { fingerprint })
    },
    onSuccess: (state) => {
      setInteractionState({ slug, state })
      updatePostInteractionCaches(queryClient, slug, state)
    },
  })
  const likeMutation = useMutation({
    mutationFn: async (liked: boolean) => {
      const fingerprint = await getVisitorFingerprint()
      return setPublicPostLike(slug, { fingerprint, liked })
    },
    onSuccess: (state, likedArg) => {
      if (likedArg && state.liked) {
        setLikeBurstKey((current) => current + 1)
      }
      setInteractionState({ slug, state })
      updatePostInteractionCaches(queryClient, slug, state)
    },
  })
  const currentInteractionState = useMemo(
    () => (interactionState?.slug === slug ? interactionState.state : null),
    [interactionState, slug],
  )
  const isRawDocument = Boolean(
    post && post.content_mode === 'html' && post.raw_doc,
  )
  const headings = useMemo(
    () =>
      !isRawDocument && headingsState.slug === slug ? headingsState.items : [],
    [headingsState, isRawDocument, slug],
  )
  const handleHeadingsReady = useCallback(
    (items: ProseHeading[]) => {
      setHeadingsState({ slug, items })
    },
    [slug],
  )
  const tocSections = useMemo(() => buildTocSections(headings), [headings])
  const isPostNotFound = postError instanceof ApiError && postError.status === 404
  const postErrorTitle = isPostNotFound ? '没有找到这篇文章' : '文章暂时无法打开'
  const postErrorDescription = isPostNotFound
    ? '它可能还未发布，或者已经被设为隐藏。'
    : publicErrorMessage(
        postError,
        '网络或加密会话暂时不可用，请返回列表稍后再试。',
      )
  const interactionError = viewMutation.error ?? likeMutation.error
  const interactionErrorMessage = interactionError
    ? publicErrorMessage(interactionError, '互动状态暂时无法同步。')
    : null

  useEffect(() => {
    if (
      !post ||
      !slug ||
      viewMutation.isPending ||
      currentInteractionState ||
      recordedViewSlugRef.current === slug
    ) {
      return
    }
    recordedViewSlugRef.current = slug
    viewMutation.mutate()
  }, [currentInteractionState, post, slug, viewMutation])

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.scrollY
      const scrollable =
        document.documentElement.scrollHeight - window.innerHeight
      const progress =
        scrollable > 0 ? Math.min(100, Math.max(0, (scrollTop / scrollable) * 100)) : 0
      setShowBackTop(scrollTop > 420)
      setReadingProgress(progress)
      if (progress >= 94 || (scrollable <= 120 && scrollTop >= 0)) {
        setFinishedReadSlug((current) => (current === slug ? current : slug))
      }
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [slug])

  useEffect(() => {
    if (headings.length === 0) {
      return
    }
    const elements = headings
      .map((heading) => document.getElementById(heading.id))
      .filter((node): node is HTMLElement => node !== null)
    if (elements.length === 0) {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]?.target.id) {
          setActiveHeadingId(visible[0].target.id)
        }
      },
      { rootMargin: '-96px 0px -68% 0px', threshold: 0 },
    )
    elements.forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [headings])

  const syncTocIndicator = useCallback(() => {
    const list = tocListRef.current
    if (!list || !activeHeadingId) {
      setTocIndicator((current) =>
        current.opacity === 0 ? current : { ...current, opacity: 0 },
      )
      return
    }
    const activeLink = list.querySelector<HTMLElement>('a.is-active')
    if (!activeLink) {
      setTocIndicator((current) =>
        current.opacity === 0 ? current : { ...current, opacity: 0 },
      )
      return
    }
    const listRect = list.getBoundingClientRect()
    const linkRect = activeLink.getBoundingClientRect()
    setTocIndicator({
      height: Math.max(14, linkRect.height - 2),
      opacity: 1,
      top: linkRect.top - listRect.top + 1,
    })
  }, [activeHeadingId])

  useLayoutEffect(() => {
    syncTocIndicator()
  }, [collapsedH2Ids, isTocCollapsed, isTocHidden, syncTocIndicator, headings])

  useEffect(() => {
    if (!isCoverExpanded && !isMobileTocOpen) {
      return
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCoverExpanded(false)
        setIsMobileTocOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isCoverExpanded, isMobileTocOpen])

  usePageSeo({
    title: post?.seo_title ?? post?.title ?? '文章',
    description:
      post?.seo_description ?? post?.summary ?? `${siteSettings.title}文章`,
    path: slug ? `/posts/${slug}` : '/posts',
    keywords: post?.seo_keywords ?? post?.tag_names.join(',') ?? null,
    imageUrl: post ? postCoverUrl(post) : null,
    type: 'article',
  })

  if (isLoading) {
    return (
      <div className="page-flow page-flow--reading">
        <PublicArticleSkeleton />
      </div>
    )
  }

  if (isError || !post) {
    return (
      <div className="page-flow page-flow--reading">
        <section className="page-heading page-heading--compact">
          <small>POST</small>
          <h1>{postErrorTitle}</h1>
          <p>{postErrorDescription}</p>
        </section>
        <Link className="timeline-link" to="/posts">
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          返回文章列表
        </Link>
      </div>
    )
  }

  const viewCount = currentInteractionState?.view_count ?? post.view_count
  const likeCount = currentInteractionState?.like_count ?? post.like_count
  const liked = currentInteractionState?.liked ?? false
  const hasCustomCover = Boolean(post.cover_image_url)
  const hasToc = headings.length >= 2
  const showSideToc = hasToc && !isTocHidden

  function toggleTocSection(sectionId: string) {
    setCollapsedH2Ids((current) => {
      const next = new Set(current)
      if (next.has(sectionId)) {
        next.delete(sectionId)
      } else {
        next.add(sectionId)
      }
      return next
    })
  }

  return (
    <>
      <div className="reading-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${readingProgress / 100})` }} />
      </div>
      <div className={showSideToc ? 'post-reading-layout post-reading-layout--with-toc' : 'post-reading-layout'}>
        <article className="page-flow page-flow--reading post-detail">
          <div className="post-detail__topbar">
            <Link className="timeline-link" to="/posts">
              <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
              返回文章列表
            </Link>
            {hasToc ? (
              <div className="post-detail__topbar-actions">
                {isTocHidden ? (
                  <button
                    className="post-toc-restore-button"
                    onClick={() => setIsTocHidden(false)}
                    type="button"
                  >
                    <List size={14} strokeWidth={1.8} aria-hidden="true" />
                    显示目录
                  </button>
                ) : null}
                <button
                  aria-expanded={isMobileTocOpen}
                  className="post-toc-mobile-trigger"
                  onClick={() => setIsMobileTocOpen(true)}
                  type="button"
                >
                  <List size={14} strokeWidth={1.8} aria-hidden="true" />
                  目录
                  <small>{headings.length}</small>
                </button>
              </div>
            ) : null}
          </div>
          <header
            className={
              hasCustomCover
                ? 'page-heading page-heading--article post-detail__header post-detail__header--with-cover'
                : 'page-heading page-heading--article post-detail__header'
            }
          >
            <div className="post-detail__header-main">
              <small>POST</small>
              <h1>{post.seo_title ?? post.title}</h1>
              {post.summary || post.seo_description ? (
                <p>{post.summary ?? post.seo_description}</p>
              ) : null}
              <div className="post-detail__meta">
                <time>{formatPostDate(post.published_at)}</time>
                {post.category_names.map((category) => {
                  const catSlug = categorySlugByName.get(category)
                  return catSlug ? (
                    <Link
                      className="post-detail__meta-link"
                      key={category}
                      to={`/categories/${catSlug}`}
                    >
                      {category}
                    </Link>
                  ) : (
                    <span key={category}>{category}</span>
                  )
                })}
                <span>
                  <Clock3 size={15} strokeWidth={1.8} aria-hidden="true" />
                  {getReadingMinutes(post.word_count)} 分钟
                </span>
                <span>{formatPostWordCount(post.word_count)}</span>
                <span>
                  <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
                  {viewCount}
                </span>
                <a className="post-detail__meta-link" href="#post-comments">
                  <MessageCircle size={15} strokeWidth={1.8} aria-hidden="true" />
                  {post.comment_count}
                </a>
              </div>
              {post.tag_names.length > 0 ? (
                <div className="post-taxonomy">
                  {post.tag_names.map((tag) => {
                    const tagSlug = tagSlugByName.get(tag)
                    return tagSlug ? (
                      <Link
                        className="post-taxonomy__link"
                        key={tag}
                        to={`/tags/${tagSlug}`}
                      >
                        #{tag}
                      </Link>
                    ) : (
                      <span className="post-taxonomy__label" key={tag}>
                        #{tag}
                      </span>
                    )
                  })}
                </div>
              ) : null}
            </div>
            {hasCustomCover ? (
              <button
                aria-label="放大查看封面图"
                className="post-detail__cover-thumb paper-print-frame"
                onClick={() => setIsCoverExpanded(true)}
                onPointerMove={handlePaperWetMove}
                title="点击查看大图"
                type="button"
              >
                <img alt={post.title} src={postCoverUrl(post)} />
              </button>
            ) : null}
          </header>
          {post.content_mode === 'html' && post.raw_doc ? (
            <CodeEmbedFrame
              chrome="bare"
              className="post-raw-document"
              payload={post.raw_doc}
              variant="document"
            />
          ) : (
            <MathHtml
              className="post-prose"
              embeds={post.embeds}
              enhanceCodeBlocks
              html={post.content_html}
              onHeadingsReady={handleHeadingsReady}
            />
          )}
          <div className="post-detail__afterword">
            <div className="post-detail__endcap">
              <div className="post-detail__endcap-copy">
                <strong>如果这篇文章对你有帮助</strong>
                <small>可以点个赞，或者在下面留一句话。</small>
              </div>
              <div className="post-detail__endcap-actions">
                <span className="post-detail__endcap-seals">
                  {finishedReadSlug === slug ? (
                    <CinnabarSeal
                      glyph="阅"
                      size={34}
                      tilt={-6}
                      title="已阅此篇"
                      variant="solid"
                    />
                  ) : null}
                  {liked ? (
                    <CinnabarSeal
                      glyph="善"
                      key={`liked-seal-${likeBurstKey}`}
                      size={34}
                      tilt={5}
                      title="已赞同"
                      variant="outline"
                    />
                  ) : null}
                </span>
                <button
                  type="button"
                  className={liked ? 'post-like-button is-liked' : 'post-like-button'}
                  aria-pressed={liked}
                  aria-label={liked ? '取消点赞' : '点赞'}
                  disabled={likeMutation.isPending}
                  onClick={() => likeMutation.mutate(!liked)}
                >
                  <span className="post-like-button__icon-wrap">
                    <Heart
                      className={likeBurstKey > 0 && liked ? 'post-like-button__heart is-burst' : 'post-like-button__heart'}
                      key={`endcap-heart-${likeBurstKey}`}
                      size={17}
                      strokeWidth={liked ? 2.4 : 1.9}
                      aria-hidden="true"
                    />
                    {likeBurstKey > 0 && liked ? (
                      <PlumSparks key={`endcap-sparks-${likeBurstKey}`} />
                    ) : null}
                  </span>
                  <span className="post-like-button__count" key={`endcap-count-${likeCount}`}>
                    {liked ? '已赞' : '赞同'} · {likeCount}
                  </span>
                </button>
                <Link className="text-button text-button--secondary" to="/posts">
                  继续阅读其他文章
                </Link>
              </div>
            </div>
            <PostComments
              key={slug}
              slug={slug}
              initialCount={post.comment_count}
            />
          </div>
        </article>
        {showSideToc ? (
          <aside className="post-toc" aria-label="文章目录">
            <div className="post-toc__inner">
              <div className="post-toc__header">
                <button
                  aria-expanded={!isTocCollapsed}
                  className="post-toc__toggle"
                  onClick={() => setIsTocCollapsed((current) => !current)}
                  type="button"
                >
                  <List size={14} strokeWidth={1.8} aria-hidden="true" />
                  <span>目录</span>
                  <small>{headings.length}</small>
                  {isTocCollapsed ? (
                    <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <ChevronUp size={14} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </button>
                <button
                  aria-label="隐藏目录"
                  className="post-toc__hide"
                  onClick={() => setIsTocHidden(true)}
                  title="隐藏目录"
                  type="button"
                >
                  <PanelRightClose size={14} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
              <div
                className={
                  isTocCollapsed
                    ? 'post-toc__collapse'
                    : 'post-toc__collapse is-open'
                }
              >
                <div className="post-toc__collapse-inner">
                  <ol className="post-toc__list" ref={tocListRef}>
                    <li
                      aria-hidden="true"
                      className="post-toc__active-rail"
                      style={{
                        height: `${tocIndicator.height}px`,
                        opacity: tocIndicator.opacity,
                        transform: `translate3d(0, ${tocIndicator.top}px, 0)`,
                      }}
                    />
                    {tocSections.map((section) => {
                      const hasChildren = section.children.length > 0
                      const isSectionCollapsed = collapsedH2Ids.has(section.heading.id)

                      return (
                        <li className="post-toc__section" key={section.heading.id}>
                          <div className="post-toc__row">
                            {hasChildren ? (
                              <button
                                aria-expanded={!isSectionCollapsed}
                                aria-label={
                                  isSectionCollapsed
                                    ? `展开 ${section.heading.text}`
                                    : `收起 ${section.heading.text}`
                                }
                                className={
                                  isSectionCollapsed
                                    ? 'post-toc__branch-toggle'
                                    : 'post-toc__branch-toggle is-expanded'
                                }
                                onClick={() => toggleTocSection(section.heading.id)}
                                type="button"
                              >
                                <ChevronRight size={13} strokeWidth={1.8} aria-hidden="true" />
                              </button>
                            ) : (
                              <span className="post-toc__branch-spacer" aria-hidden="true" />
                            )}
                            <a
                              className={
                                activeHeadingId === section.heading.id ? 'is-active' : undefined
                              }
                              href={`#${section.heading.id}`}
                            >
                              {section.heading.text}
                            </a>
                          </div>
                          {hasChildren ? (
                            <div
                              className={
                                isSectionCollapsed
                                  ? 'post-toc__branch-collapse'
                                  : 'post-toc__branch-collapse is-open'
                              }
                            >
                              <div className="post-toc__branch-collapse-inner">
                                <ol className="post-toc__sublist">
                                  {section.children.map((child) => (
                                    <li className="post-toc__item post-toc__item--sub" key={child.id}>
                                      <a
                                        className={activeHeadingId === child.id ? 'is-active' : undefined}
                                        href={`#${child.id}`}
                                      >
                                        {child.text}
                                      </a>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ol>
                </div>
              </div>
            </div>
          </aside>
        ) : null}
      </div>
      {isCoverExpanded && hasCustomCover
        ? createPortal(
            <div
              aria-label="封面预览"
              aria-modal="true"
              className="post-cover-lightbox"
              onClick={() => setIsCoverExpanded(false)}
              role="dialog"
            >
              <button
                aria-label="关闭大图"
                className="icon-button post-cover-lightbox__close"
                onClick={() => setIsCoverExpanded(false)}
                type="button"
              >
                <X size={18} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <img
                alt={post.title}
                onClick={(event) => event.stopPropagation()}
                src={postCoverUrl(post)}
              />
            </div>,
            document.body,
          )
        : null}
      {isMobileTocOpen && hasToc
        ? createPortal(
            <div
              className="post-toc-sheet-overlay"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setIsMobileTocOpen(false)
                }
              }}
              role="presentation"
            >
              <div
                aria-labelledby="post-toc-sheet-title"
                aria-modal="true"
                className="post-toc-sheet"
                role="dialog"
              >
                <div className="post-toc-sheet__header">
                  <div className="post-toc-sheet__title">
                    <List size={16} strokeWidth={1.8} aria-hidden="true" />
                    <h2 id="post-toc-sheet-title">文章目录</h2>
                    <small>{headings.length}</small>
                  </div>
                  <button
                    aria-label="关闭目录"
                    className="icon-button"
                    onClick={() => setIsMobileTocOpen(false)}
                    type="button"
                  >
                    <X size={17} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
                <ol className="post-toc__list post-toc-sheet__list">
                  {tocSections.map((section) => {
                    const hasChildren = section.children.length > 0
                    const isSectionCollapsed = collapsedH2Ids.has(section.heading.id)

                    return (
                      <li className="post-toc__section" key={section.heading.id}>
                        <div className="post-toc__row">
                          {hasChildren ? (
                            <button
                              aria-expanded={!isSectionCollapsed}
                              aria-label={
                                isSectionCollapsed
                                  ? `展开 ${section.heading.text}`
                                  : `收起 ${section.heading.text}`
                              }
                              className="post-toc__branch-toggle"
                              onClick={() => toggleTocSection(section.heading.id)}
                              type="button"
                            >
                              {isSectionCollapsed ? (
                                <ChevronRight size={14} strokeWidth={1.8} aria-hidden="true" />
                              ) : (
                                <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            <span className="post-toc__branch-spacer" aria-hidden="true" />
                          )}
                          <a
                            className={
                              activeHeadingId === section.heading.id ? 'is-active' : undefined
                            }
                            href={`#${section.heading.id}`}
                            onClick={() => setIsMobileTocOpen(false)}
                          >
                            {section.heading.text}
                          </a>
                        </div>
                        {hasChildren && !isSectionCollapsed ? (
                          <ol className="post-toc__sublist">
                            {section.children.map((child) => (
                              <li className="post-toc__item post-toc__item--sub" key={child.id}>
                                <a
                                  className={activeHeadingId === child.id ? 'is-active' : undefined}
                                  href={`#${child.id}`}
                                  onClick={() => setIsMobileTocOpen(false)}
                                >
                                  {child.text}
                                </a>
                              </li>
                            ))}
                          </ol>
                        ) : null}
                      </li>
                    )
                  })}
                </ol>
              </div>
            </div>,
            document.body,
          )
        : null}
      <div className="post-detail-actions" aria-label="文章快捷操作">
        {interactionErrorMessage ? (
          <span className="post-detail-actions__notice" role="alert">
            {interactionErrorMessage}
          </span>
        ) : null}
        {hasToc ? (
          <>
            {isTocHidden ? (
              <button
                aria-label="显示文章目录"
                className="post-action-pill post-action-pill--toc"
                onClick={() => setIsTocHidden(false)}
                title="显示目录"
                type="button"
              >
                <List size={17} strokeWidth={1.8} aria-hidden="true" />
                <span>目录</span>
              </button>
            ) : null}
            <button
              aria-expanded={isMobileTocOpen}
              aria-label="打开文章目录"
              className="post-action-pill post-action-pill--toc-mobile"
              onClick={() => setIsMobileTocOpen(true)}
              title="文章目录"
              type="button"
            >
              <List size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>目录</span>
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={liked ? 'post-like-button is-liked' : 'post-like-button'}
          aria-pressed={liked}
          aria-label={liked ? '取消点赞' : '点赞'}
          disabled={likeMutation.isPending}
          onClick={() => likeMutation.mutate(!liked)}
        >
          <span className="post-like-button__icon-wrap">
            <Heart
              className={likeBurstKey > 0 && liked ? 'post-like-button__heart is-burst' : 'post-like-button__heart'}
              key={`fab-heart-${likeBurstKey}`}
              size={18}
              strokeWidth={liked ? 2.4 : 1.9}
              aria-hidden="true"
            />
            {likeBurstKey > 0 && liked ? (
              <PlumSparks key={`fab-sparks-${likeBurstKey}`} />
            ) : null}
          </span>
          <span className="post-like-button__count" key={`fab-count-${likeCount}`}>
            {likeCount}
          </span>
        </button>
        <a
          aria-label="跳到评论区"
          className="post-action-pill"
          href="#post-comments"
          title="评论"
        >
          <MessageCircle size={17} strokeWidth={1.8} aria-hidden="true" />
          <span>{post.comment_count}</span>
        </a>
        <button
          aria-hidden={!showBackTop}
          aria-label="回到顶部"
          className={
            showBackTop
              ? 'post-action-pill post-action-pill--icon post-action-pill--back-top is-visible'
              : 'post-action-pill post-action-pill--icon post-action-pill--back-top'
          }
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          tabIndex={showBackTop ? 0 : -1}
          title="回到顶部"
          type="button"
        >
          <ArrowUp size={17} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}

const PLUM_SPARK_ANGLES = [0, 60, 120, 180, 240, 300]

function PlumSparks() {
  return (
    <span className="post-like-button__sparks" aria-hidden="true">
      {PLUM_SPARK_ANGLES.map((angle) => (
        <span
          className="post-like-button__spark"
          key={angle}
          style={{ '--spark-angle': `${angle}deg` } as CSSProperties}
        />
      ))}
    </span>
  )
}

function buildTocSections(headings: ProseHeading[]) {
  const sections: Array<{ heading: ProseHeading; children: ProseHeading[] }> = []
  for (const heading of headings) {
    if (heading.level === 2 || sections.length === 0) {
      sections.push({ heading, children: [] })
    } else {
      sections[sections.length - 1]?.children.push(heading)
    }
  }
  return sections
}

function updatePostInteractionCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  slug: string,
  state: PublicPostInteractionState,
) {
  queryClient.setQueryData(['public-post', slug], (current: unknown) =>
    updatePostLikeFields(current, state),
  )
  queryClient.setQueriesData(
    { queryKey: ['public-posts'] },
    (current: unknown) => {
      if (!isPublicPostListResponse(current)) {
        return current
      }
      return {
        ...current,
        items: current.items.map((item) =>
          item.slug === slug ? updatePostLikeFields(item, state) : item,
        ),
      }
    },
  )
}

function updatePostLikeFields<T>(value: T, state: PublicPostInteractionState): T {
  if (!value || typeof value !== 'object') {
    return value
  }
  return {
    ...value,
    view_count: state.view_count,
    like_count: state.like_count,
  }
}

function isPublicPostListResponse(
  value: unknown,
): value is PublicPostListResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray((value as { items?: unknown }).items)
  )
}
