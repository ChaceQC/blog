import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  BellDot,
  CheckCircle2,
  Clock3,
  FilePlus2,
  FolderOpen,
} from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'

import { invalidatePostCaches } from '../../app/queryInvalidation.ts'
import { StatusBadge, type StatusTone } from '../../components/StatusBadge.tsx'
import { hasAnyAdminPermission } from '../../features/auth/permissions.ts'
import { useAuth } from '../../features/auth/useAuth.ts'
import { listAdminComments } from '../../features/comments/adminApi.ts'
import { listAdminPosts } from '../../features/content/api.ts'
import { contentStatusLabels } from '../../features/content/contentLabels.ts'
import {
  computeScheduledRefreshDelayMs,
  findNextScheduledPublishAt,
} from '../../features/content/scheduledRefresh.ts'
import { listAdminFiles } from '../../features/files/adminApi.ts'
import { FileQueuePreview } from '../../features/files/FileQueuePreview.tsx'
import { listAdminFriendLinks } from '../../features/links/adminApi.ts'
import { adminAccess } from './adminAccess.ts'

import type { ContentStatus } from '../../features/content/types.ts'

const postStatusTone: Record<ContentStatus, StatusTone> = {
  draft: 'draft',
  published: 'published',
  scheduled: 'scheduled',
  archived: 'archived',
}

export function AdminDashboardPage() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const canWritePosts =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.posts)
  const canReviewComments =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.comments)
  const canReviewLinks =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.links)
  const canManageFiles =
    session !== null && hasAnyAdminPermission(session.user, adminAccess.files)

  const { data, dataUpdatedAt, isError, isLoading } = useQuery({
    queryKey: ['admin-posts', 'dashboard'],
    queryFn: listAdminPosts,
    enabled: canWritePosts,
  })
  const filesQuery = useQuery({
    queryKey: ['admin-files'],
    queryFn: listAdminFiles,
    enabled: canManageFiles,
  })
  const pendingCommentsQuery = useQuery({
    queryKey: ['admin-comments', 'pending', 'count'],
    queryFn: ({ signal }) =>
      listAdminComments({ status: 'pending', limit: 1, offset: 0, signal }),
    enabled: canReviewComments,
  })
  const friendLinksQuery = useQuery({
    queryKey: ['admin-friend-links'],
    queryFn: listAdminFriendLinks,
    enabled: canReviewLinks,
  })

  const posts = useMemo(() => data?.items ?? [], [data?.items])
  const nextScheduledAt = useMemo(
    () => findNextScheduledPublishAt(posts),
    [posts],
  )

  useEffect(() => {
    if (!canWritePosts || nextScheduledAt === null) {
      return
    }
    const delayMs = computeScheduledRefreshDelayMs(
      nextScheduledAt,
      Math.max(Date.now(), dataUpdatedAt),
    )
    if (delayMs === null) {
      return
    }

    const timer = window.setTimeout(() => {
      // invalidatePostCaches 已包含 ['admin-posts'] 前缀（覆盖 ['admin-posts', 'dashboard']）与前台文章缓存
      void invalidatePostCaches(queryClient)
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [canWritePosts, dataUpdatedAt, nextScheduledAt, queryClient])
  const files = filesQuery.data?.items ?? []
  const publishedCount = posts.filter((post) => post.status === 'published').length
  const draftCount = posts.filter((post) => post.status === 'draft').length
  const pendingCommentCount = pendingCommentsQuery.data?.total ?? 0
  const pendingLinkCount = useMemo(
    () =>
      (friendLinksQuery.data?.items ?? []).filter(
        (item) => item.status === 'pending',
      ).length,
    [friendLinksQuery.data?.items],
  )
  const pendingTotal = pendingCommentCount + pendingLinkCount

  const pendingHint = useMemo(() => {
    const parts: string[] = []
    if (canReviewComments) {
      parts.push(`评论 ${pendingCommentCount}`)
    }
    if (canReviewLinks) {
      parts.push(`友链 ${pendingLinkCount}`)
    }
    return parts.length > 0 ? parts.join(' · ') : '暂无待审'
  }, [canReviewComments, canReviewLinks, pendingCommentCount, pendingLinkCount])

  const pendingTarget =
    pendingCommentCount > 0 || !canReviewLinks
      ? '/admin/comments'
      : '/admin/links'

  const metrics = [
    {
      label: '已发布文章',
      value: isLoading ? '…' : String(publishedCount),
      hint: `共 ${posts.length} 篇文章`,
      to: '/admin/posts?status=published',
      icon: CheckCircle2,
      highlight: false,
    },
    {
      label: '草稿箱',
      value: isLoading ? '…' : String(draftCount),
      hint: draftCount > 0 ? '继续完善草稿' : '暂无未完成草稿',
      to: '/admin/posts?status=draft',
      icon: Clock3,
      highlight: false,
    },
    {
      label: '待处理审核',
      value:
        pendingCommentsQuery.isLoading || friendLinksQuery.isLoading
          ? '…'
          : String(pendingTotal),
      hint: pendingHint,
      to: pendingTarget,
      icon: BellDot,
      highlight: pendingTotal > 0,
    },
    {
      label: '素材库',
      value: filesQuery.isLoading ? '…' : String(files.length),
      hint: '图片与附件管理',
      to: '/admin/files',
      icon: FolderOpen,
      highlight: false,
    },
  ]

  return (
    <div className="admin-flow">
      <section className="admin-heading admin-heading--with-action">
        <span>书房</span>
        <h1>今天写点什么</h1>
        {canWritePosts ? (
          <Link
            className="text-button admin-heading__action"
            to="/admin/posts?new=1"
          >
            <FilePlus2 size={17} strokeWidth={1.8} aria-hidden="true" />
            写新文章
          </Link>
        ) : null}
      </section>

      <section className="metric-grid">
        {metrics.map((metric) => {
          const Icon = metric.icon

          return (
            <Link
              className={
                metric.highlight
                  ? 'metric metric--link metric--attention'
                  : 'metric metric--link'
              }
              key={metric.label}
              to={metric.to}
            >
              <div className="metric__top">
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                <ArrowUpRight
                  className="metric__arrow"
                  size={15}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
              <small>{metric.hint}</small>
            </Link>
          )
        })}
      </section>

      <div className="admin-columns">
        <section className="admin-panel">
          <div className="section-heading">
            <span>最近文章</span>
            <Link className="admin-section-link" to="/admin/posts">
              {isLoading ? '加载中' : `查看全部 ${posts.length} 篇`}
            </Link>
          </div>
          <div className="admin-table">
            {posts.slice(0, 6).map((post) => (
              <Link
                className="admin-table__row admin-table__row--link"
                key={post.id}
                to={`/admin/posts?id=${post.id}`}
              >
                <span>
                  <strong>{post.title}</strong>
                  <small>/{post.slug}</small>
                </span>
                <StatusBadge tone={postStatusTone[post.status]}>
                  {contentStatusLabels[post.status]}
                </StatusBadge>
              </Link>
            ))}
            {isError ? <p className="form-error">文章列表暂时打不开</p> : null}
            {!isLoading && !isError && posts.length === 0 ? (
              <p className="empty-state">还没有文章，点击右上角开始写作。</p>
            ) : null}
          </div>
        </section>
        <FileQueuePreview />
      </div>
    </div>
  )
}
