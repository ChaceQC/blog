import {
  Blocks,
  ExternalLink,
  FileText,
  Files,
  FolderOpen,
  Link as LinkIcon,
  LogOut,
  Menu,
  MessageSquare,
  Navigation,
  Newspaper,
  ScrollText,
  Settings,
  X,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { AdminFeedbackProvider } from '../../components/AdminFeedbackProvider.tsx'
import { hasAnyAdminPermission } from '../../features/auth/permissions.ts'
import { useAuth } from '../../features/auth/useAuth.ts'
import { listAdminComments } from '../../features/comments/adminApi.ts'
import { listAdminFriendLinks } from '../../features/links/adminApi.ts'
import { getPublicSiteProfile } from '../../features/settings/api.ts'
import { siteSettings } from '../../features/settings/siteSettings.ts'
import { adminAccess } from './adminAccess.ts'

type AdminNavGroupId = 'content' | 'directory' | 'system'

type AdminNavItem = {
  to: string
  label: string
  pageTitle: string
  icon: typeof FileText
  permissions: readonly string[]
  group: AdminNavGroupId
  badgeKey?: 'comments' | 'links'
}

const adminNavGroups: Array<{ id: AdminNavGroupId; label: string }> = [
  { id: 'content', label: '内容' },
  { id: 'directory', label: '外链' },
  { id: 'system', label: '系统' },
]

const adminLinks: AdminNavItem[] = [
  {
    to: '/admin',
    label: '总览',
    pageTitle: '总览',
    icon: FileText,
    permissions: adminAccess.dashboard,
    group: 'content',
  },
  {
    to: '/admin/posts',
    label: '文章',
    pageTitle: '文章管理',
    icon: Newspaper,
    permissions: adminAccess.posts,
    group: 'content',
  },
  {
    to: '/admin/components',
    label: '组件库',
    pageTitle: '组件库',
    icon: Blocks,
    permissions: adminAccess.posts,
    group: 'content',
  },
  {
    to: '/admin/comments',
    label: '评论',
    pageTitle: '评论审核',
    icon: MessageSquare,
    permissions: adminAccess.comments,
    group: 'content',
    badgeKey: 'comments',
  },
  {
    to: '/admin/pages',
    label: '页面',
    pageTitle: '页面管理',
    icon: Files,
    permissions: adminAccess.pages,
    group: 'content',
  },
  {
    to: '/admin/files',
    label: '文件',
    pageTitle: '素材库',
    icon: FolderOpen,
    permissions: adminAccess.files,
    group: 'content',
  },
  {
    to: '/admin/links',
    label: '友链',
    pageTitle: '友链管理',
    icon: LinkIcon,
    permissions: adminAccess.links,
    group: 'directory',
    badgeKey: 'links',
  },
  {
    to: '/admin/site-nav',
    label: '导航',
    pageTitle: '导航条目',
    icon: Navigation,
    permissions: adminAccess.siteNav,
    group: 'directory',
  },
  {
    to: '/admin/logs',
    label: '日志',
    pageTitle: '日志',
    icon: ScrollText,
    permissions: adminAccess.logs,
    group: 'system',
  },
  {
    to: '/admin/settings',
    label: '设置',
    pageTitle: '站点资料',
    icon: Settings,
    permissions: adminAccess.settings,
    group: 'system',
  },
]

export function AdminLayout({ children }: PropsWithChildren) {
  const { logout, session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const { data: siteProfile } = useQuery({
    queryKey: ['public-site-profile'],
    queryFn: ({ signal }) => getPublicSiteProfile({ signal }),
  })

  const canReviewComments =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.comments)
  const canReviewLinks =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.links)

  const pendingCommentsQuery = useQuery({
    queryKey: ['admin-comments', 'pending', 'count'],
    queryFn: ({ signal }) =>
      listAdminComments({ status: 'pending', limit: 1, offset: 0, signal }),
    enabled: canReviewComments,
    staleTime: 30_000,
  })
  const friendLinksQuery = useQuery({
    queryKey: ['admin-friend-links'],
    queryFn: listAdminFriendLinks,
    enabled: canReviewLinks,
    staleTime: 30_000,
  })

  const pendingCommentsCount = pendingCommentsQuery.data?.total ?? 0
  const pendingLinksCount = useMemo(
    () =>
      (friendLinksQuery.data?.items ?? []).filter(
        (item) => item.status === 'pending',
      ).length,
    [friendLinksQuery.data?.items],
  )

  const title = siteProfile?.title ?? siteSettings.title
  const visibleLinks = useMemo(
    () =>
      session === null
        ? []
        : adminLinks.filter((item) =>
            hasAnyAdminPermission(session.user, item.permissions),
          ),
    [session],
  )

  const groupedLinks = useMemo(
    () =>
      adminNavGroups
        .map((group) => ({
          ...group,
          items: visibleLinks.filter((item) => item.group === group.id),
        }))
        .filter((group) => group.items.length > 0),
    [visibleLinks],
  )

  const activeLink = useMemo(() => {
    const pathname = location.pathname.replace(/\/+$/, '') || '/admin'
    return (
      visibleLinks.find((item) =>
        item.to === '/admin'
          ? pathname === '/admin'
          : pathname === item.to || pathname.startsWith(`${item.to}/`),
      ) ?? visibleLinks[0]
    )
  }, [location.pathname, visibleLinks])

  useEffect(() => {
    document.body.classList.add('admin-mode')
    return () => {
      document.body.classList.remove('admin-mode')
    }
  }, [])

  useEffect(() => {
    document.title = activeLink ? `${activeLink.pageTitle} · ${title}` : title
  }, [activeLink, title])

  useEffect(() => {
    if (!mobileNavOpen) {
      return
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileNavOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileNavOpen])

  async function handleLogout() {
    await logout()
    navigate('/admin/login', { replace: true })
  }

  function badgeCountFor(key?: 'comments' | 'links') {
    if (key === 'comments') {
      return pendingCommentsCount
    }
    if (key === 'links') {
      return pendingLinksCount
    }
    return 0
  }

  return (
    <AdminFeedbackProvider>
      <div className="admin-shell">
        <header className="admin-mobile-bar">
          <button
            aria-expanded={mobileNavOpen}
            aria-label={mobileNavOpen ? '关闭导航菜单' : '打开导航菜单'}
            className="icon-button"
            onClick={() => setMobileNavOpen((current) => !current)}
            type="button"
          >
            {mobileNavOpen ? (
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Menu size={18} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
          <span className="admin-mobile-bar__title">
            <strong>{activeLink?.pageTitle ?? '管理台'}</strong>
            <small>{title}</small>
          </span>
          <a
            aria-label="在新标签页查看前台"
            className="icon-button"
            href="/"
            rel="noreferrer"
            target="_blank"
            title="查看前台"
          >
            <ExternalLink size={16} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </header>

        {mobileNavOpen ? (
          <div
            aria-hidden="true"
            className="admin-sidebar-backdrop"
            onClick={() => setMobileNavOpen(false)}
          />
        ) : null}

        <aside
          className={
            mobileNavOpen
              ? 'admin-sidebar admin-sidebar--open'
              : 'admin-sidebar'
          }
        >
          <div className="admin-sidebar__header">
            <NavLink
              className="brand brand--admin"
              onClick={() => setMobileNavOpen(false)}
              to="/admin"
            >
              <span>{title}</span>
              <small>书房管理台</small>
            </NavLink>
            <button
              aria-label="关闭导航菜单"
              className="icon-button admin-sidebar__close"
              onClick={() => setMobileNavOpen(false)}
              type="button"
            >
              <X size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="后台导航" className="admin-nav">
            {groupedLinks.map((group) => (
              <div className="admin-nav-group" key={group.id}>
                <span className="admin-nav-group__label">{group.label}</span>
                {group.items.map((item) => {
                  const Icon = item.icon
                  const badgeCount = badgeCountFor(item.badgeKey)

                  return (
                    <NavLink
                      end={item.to === '/admin'}
                      key={item.to}
                      onClick={() => setMobileNavOpen(false)}
                      to={item.to}
                    >
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      <span className="admin-nav__label">{item.label}</span>
                      {badgeCount > 0 ? (
                        <span
                          aria-label={`${badgeCount} 条待处理`}
                          className="admin-nav__badge"
                        >
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      ) : null}
                    </NavLink>
                  )
                })}
              </div>
            ))}
          </nav>

          <div className="admin-sidebar__footer">
            <a
              className="admin-public-link"
              href="/"
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink size={15} strokeWidth={1.8} aria-hidden="true" />
              <span>查看前台站点</span>
            </a>
            <div className="admin-session">
              <span>{session?.user.display_name ?? session?.user.username}</span>
              <button
                className="icon-button icon-button--dark"
                onClick={handleLogout}
                title="退出登录"
                type="button"
              >
                <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">退出登录</span>
              </button>
            </div>
          </div>
        </aside>

        <main className="admin-main">{children ?? <Outlet />}</main>
      </div>
    </AdminFeedbackProvider>
  )
}
