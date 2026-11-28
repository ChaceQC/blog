import {
  BookOpen,
  Compass,
  FileText,
  FolderOpen,
  Link as LinkIcon,
  Rss,
  Settings,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import {
  isRateLimitError,
  RATE_LIMIT_MESSAGE,
} from '../../api/client.ts'
import { getPublicSiteProfile } from '../../features/settings/api.ts'
import { siteSettings } from '../../features/settings/siteSettings.ts'

const RATE_LIMIT_NOTICE_VISIBLE_MS = 8_000

export function PublicLayout() {
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const [rateLimitNoticeUntil, setRateLimitNoticeUntil] = useState(0)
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

  useEffect(() => {
    const isHome = pathname === '/'
    document.body.classList.toggle('public-home-mode', isHome)
    return () => {
      document.body.classList.remove('public-home-mode')
    }
  }, [pathname])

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
      <a className="skip-link" href="#public-main">
        跳到正文内容
      </a>
      <header className="site-header">
        <NavLink className="brand" to="/" end>
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={17} strokeWidth={1.8} />
          </span>
          <span className="brand-name">{title}</span>
        </NavLink>
        <nav aria-label="前台导航">
          <NavLink
            className={({ isActive }) =>
              isActive || isPostArchiveActive ? 'active' : undefined
            }
            to="/posts"
          >
            <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
            文章
          </NavLink>
          <NavLink to="/links">
            <LinkIcon size={15} strokeWidth={1.8} aria-hidden="true" />
            友链
          </NavLink>
          <NavLink to="/files">
            <FolderOpen size={15} strokeWidth={1.8} aria-hidden="true" />
            文件
          </NavLink>
          <NavLink to="/sites">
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
        <Outlet />
      </main>
      <footer className="site-footer" aria-label="站点页脚">
        <div className="site-footer__brand">
          <strong>{title}</strong>
          <span>© {new Date().getFullYear()} {owner}</span>
        </div>
        <div className="site-footer__links">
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
