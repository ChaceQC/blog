import {
  BookOpen,
  CloudRain,
  Compass,
  Feather,
  FileText,
  FolderOpen,
  Link as LinkIcon,
  Rss,
  Settings,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import {
  isRateLimitError,
  RATE_LIMIT_MESSAGE,
} from '../../api/client.ts'
import { InkClickBloom } from '../../components/InkClickBloom.tsx'
import { PaperRainCanvas } from '../../components/PaperRainCanvas.tsx'
import { getPublicSiteProfile } from '../../features/settings/api.ts'
import { siteSettings } from '../../features/settings/siteSettings.ts'

const RATE_LIMIT_NOTICE_VISIBLE_MS = 8_000
const RAIN_PREFERENCE_KEY = 'blog:paper-rain-enabled'

function readInitialRainPreference(): boolean {
  if (typeof window === 'undefined') {
    return true
  }
  try {
    const stored = window.localStorage.getItem(RAIN_PREFERENCE_KEY)
    return stored === null ? true : stored === '1'
  } catch {
    return true
  }
}

type NavIndicatorStyle = {
  left: number
  opacity: number
  width: number
}

export function PublicLayout() {
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const [rateLimitNoticeUntil, setRateLimitNoticeUntil] = useState(0)
  const [isHeaderCompact, setIsHeaderCompact] = useState(false)
  const [rainEnabled, setRainEnabled] = useState(readInitialRainPreference)
  const navRef = useRef<HTMLElement | null>(null)
  const [indicator, setIndicator] = useState<NavIndicatorStyle>({
    left: 0,
    opacity: 0,
    width: 0,
  })
  const [indicatorReady, setIndicatorReady] = useState(false)

  const { data: siteProfile, error: siteProfileError } = useQuery({
    queryKey: ['public-site-profile'],
    queryFn: ({ signal }) => getPublicSiteProfile({ signal }),
  })
  const title = siteProfile?.title ?? siteSettings.title
  const owner = siteProfile?.owner ?? siteSettings.owner
  const isPostArchiveActive =
    pathname.startsWith('/posts') ||
    pathname.startsWith('/categories') ||
    pathname.startsWith('/tags')
  const showRateLimitNotice =
    isRateLimitError(siteProfileError) || rateLimitNoticeUntil > 0

  const moveIndicatorToElement = useCallback((el: HTMLElement | null) => {
    const nav = navRef.current
    if (!nav || !el) {
      setIndicator((current) =>
        current.opacity === 0 ? current : { ...current, opacity: 0 },
      )
      return
    }
    const navRect = nav.getBoundingClientRect()
    const itemRect = el.getBoundingClientRect()
    setIndicator({
      left: itemRect.left - navRect.left + nav.scrollLeft,
      opacity: 1,
      width: itemRect.width,
    })
  }, [])

  const syncActiveIndicator = useCallback(() => {
    const nav = navRef.current
    if (!nav) {
      return
    }
    const activeLink = nav.querySelector<HTMLElement>('a.active')
    moveIndicatorToElement(activeLink)
  }, [moveIndicatorToElement])

  useLayoutEffect(() => {
    syncActiveIndicator()
    const frame = window.requestAnimationFrame(() => setIndicatorReady(true))
    return () => window.cancelAnimationFrame(frame)
  }, [pathname, syncActiveIndicator])

  useEffect(() => {
    const handleResize = () => syncActiveIndicator()
    window.addEventListener('resize', handleResize)
    if (document.fonts?.ready) {
      void document.fonts.ready.then(syncActiveIndicator)
    }
    return () => window.removeEventListener('resize', handleResize)
  }, [syncActiveIndicator])

  useEffect(() => {
    const handleScroll = () => {
      setIsHeaderCompact(window.scrollY > 36)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const isHome = pathname === '/'
    document.body.classList.toggle('public-home-mode', isHome)
    return () => {
      document.body.classList.remove('public-home-mode')
    }
  }, [pathname])

  useEffect(() => {
    document.body.classList.toggle('rain-atmosphere-active', rainEnabled)
    try {
      window.localStorage.setItem(RAIN_PREFERENCE_KEY, rainEnabled ? '1' : '0')
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
    return () => {
      document.body.classList.remove('rain-atmosphere-active')
    }
  }, [rainEnabled])

  useEffect(() => {
    const showRecentRateLimitNotice = () => {
      setRateLimitNoticeUntil(Date.now() + RATE_LIMIT_NOTICE_VISIBLE_MS)
    }
    const unsubscribeQueries = queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        isPublicQueryKey(event.query.queryKey) &&
        isRateLimitError(event.query.state.error)
      ) {
        showRecentRateLimitNotice()
      }
    })
    const unsubscribeMutations = queryClient
      .getMutationCache()
      .subscribe((event) => {
        if (
          event.type === 'updated' &&
          isRateLimitError(event.mutation.state.error)
        ) {
          showRecentRateLimitNotice()
        }
      })

    return () => {
      unsubscribeQueries()
      unsubscribeMutations()
    }
  }, [queryClient])

  useEffect(() => {
    if (rateLimitNoticeUntil <= Date.now()) {
      return
    }
    const timeoutId = window.setTimeout(
      () => setRateLimitNoticeUntil(0),
      rateLimitNoticeUntil - Date.now(),
    )
    return () => window.clearTimeout(timeoutId)
  }, [rateLimitNoticeUntil])

  return (
    <div className="public-shell">
      <PaperRainCanvas
        enabled={rainEnabled}
        mode={pathname === '/' ? 'home' : 'subtle'}
      />
      <InkClickBloom enabled />
      <a className="skip-link" href="#public-main">
        跳到正文内容
      </a>
      <header
        className={
          isHeaderCompact
            ? 'site-header site-header--scrolled'
            : 'site-header'
        }
      >
        <NavLink className="brand" to="/" end>
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={17} strokeWidth={1.8} />
          </span>
          <span className="brand-name">{title}</span>
        </NavLink>
        <nav
          aria-label="前台导航"
          ref={navRef}
          onMouseLeave={syncActiveIndicator}
        >
          <span
            aria-hidden="true"
            className={
              indicatorReady
                ? 'site-header__nav-pill site-header__nav-pill--animated'
                : 'site-header__nav-pill'
            }
            style={{
              opacity: indicator.opacity,
              transform: `translate3d(${indicator.left}px, 0, 0)`,
              width: `${indicator.width}px`,
            }}
          />
          <NavLink
            className={({ isActive }) =>
              isActive || isPostArchiveActive ? 'active' : undefined
            }
            onMouseEnter={(event) => moveIndicatorToElement(event.currentTarget)}
            onFocus={(event) => moveIndicatorToElement(event.currentTarget)}
            onBlur={syncActiveIndicator}
            to="/posts"
          >
            <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
            文章
          </NavLink>
          <NavLink
            onMouseEnter={(event) => moveIndicatorToElement(event.currentTarget)}
            onFocus={(event) => moveIndicatorToElement(event.currentTarget)}
            onBlur={syncActiveIndicator}
            to="/links"
          >
            <LinkIcon size={15} strokeWidth={1.8} aria-hidden="true" />
            友链
          </NavLink>
          <NavLink
            onMouseEnter={(event) => moveIndicatorToElement(event.currentTarget)}
            onFocus={(event) => moveIndicatorToElement(event.currentTarget)}
            onBlur={syncActiveIndicator}
            to="/files"
          >
            <FolderOpen size={15} strokeWidth={1.8} aria-hidden="true" />
            文件
          </NavLink>
          <NavLink
            onMouseEnter={(event) => moveIndicatorToElement(event.currentTarget)}
            onFocus={(event) => moveIndicatorToElement(event.currentTarget)}
            onBlur={syncActiveIndicator}
            to="/sites"
          >
            <Compass size={15} strokeWidth={1.8} aria-hidden="true" />
            导航
          </NavLink>
        </nav>
      </header>
      {showRateLimitNotice ? (
        <p className="public-shell__notice" role="alert">
          {RATE_LIMIT_MESSAGE}
        </p>
      ) : null}
      <main id="public-main">
        <div className="public-route-stage" key={pathname}>
          <Outlet />
        </div>
      </main>
      <footer className="site-footer" aria-label="站点页脚">
        <div className="site-footer__brand">
          <strong>{title}</strong>
          <span>© {new Date().getFullYear()} {owner}</span>
        </div>
        <div className="site-footer__links">
          <button
            aria-pressed={rainEnabled}
            className={
              rainEnabled
                ? 'paper-atmosphere-toggle is-active'
                : 'paper-atmosphere-toggle'
            }
            onClick={() => setRainEnabled((current) => !current)}
            title={rainEnabled ? '切换为静纸背景' : '开启细雨纸面氛围'}
            type="button"
          >
            {rainEnabled ? (
              <CloudRain size={13} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Feather size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
            <span>{rainEnabled ? '听雨' : '静纸'}</span>
          </button>
          <Link to="/posts">文章归档</Link>
          <Link to="/links">友链</Link>
          <Link to="/sites">站点目录</Link>
          <a href="/rss.xml" rel="noreferrer" target="_blank">
            <Rss size={13} strokeWidth={1.8} aria-hidden="true" />
            RSS
          </a>
          <Link className="site-footer__admin" to="/admin">
            <Settings size={13} strokeWidth={1.8} aria-hidden="true" />
            管理
          </Link>
        </div>
      </footer>
    </div>
  )
}

function isPublicQueryKey(queryKey: readonly unknown[]): boolean {
  const [scope] = queryKey
  return typeof scope === 'string' && scope.startsWith('public-')
}
