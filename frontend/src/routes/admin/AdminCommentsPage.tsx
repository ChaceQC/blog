import { useState } from 'react'

import { Check, MessageSquare, ShieldAlert, Trash2, X } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { publicErrorMessage } from '../../api/client.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge, type StatusTone } from '../../components/StatusBadge.tsx'
import {
  deleteAdminComment,
  listAdminComments,
  reviewAdminComment,
} from '../../features/comments/adminApi.ts'
import { useAuth } from '../../features/auth/useAuth.ts'

import type {
  AdminCommentItem,
  AdminCommentReviewPayload,
  AdminCommentStatusFilter,
} from '../../features/comments/types.ts'

const STATUS_TABS: Array<{ label: string; value: AdminCommentStatusFilter }> = [
  { label: '待审核', value: 'pending' },
  { label: '已发布', value: 'published' },
  { label: '全部', value: 'all' },
]

const STATUS_LABELS = {
  pending: '待审核',
  published: '已发布',
  rejected: '已拒绝',
  deleted_by_author: '作者删除',
  deleted_by_admin: '管理员删除',
  spam: '垃圾',
} as const

const STATUS_TONES: Record<keyof typeof STATUS_LABELS, StatusTone> = {
  pending: 'pending',
  published: 'published',
  rejected: 'rejected',
  deleted_by_author: 'deleted',
  deleted_by_admin: 'deleted',
  spam: 'spam',
}

const ACTION_SUCCESS_LABELS: Record<AdminCommentReviewPayload['action'], string> = {
  approve: '评论已通过并发布',
  reject: '评论已拒绝',
  spam: '已标记为垃圾评论',
  delete: '评论已删除',
}

const COMMENT_REVIEW_PAGE_SIZE = 10

function nextStatusForAction(payload: AdminCommentReviewPayload) {
  if (payload.action === 'approve') {
    return 'published'
  }
  if (payload.action === 'reject') {
    return 'rejected'
  }
  if (payload.action === 'spam') {
    return 'spam'
  }
  return 'deleted_by_admin'
}

function leavesStatusFilter(
  statusFilter: AdminCommentStatusFilter,
  comment: AdminCommentItem,
  payload: AdminCommentReviewPayload,
) {
  if (statusFilter === 'all' || comment.status !== statusFilter) {
    return false
  }
  return nextStatusForAction(payload) !== statusFilter
}

export function AdminCommentsPage() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const { confirm, notify } = useAdminFeedback()
  const [statusFilter, setStatusFilter] =
    useState<AdminCommentStatusFilter>('pending')
  const [page, setPage] = useState(0)
  const commentsQuery = useQuery({
    queryKey: ['admin-comments', statusFilter, page],
    queryFn: ({ signal }) =>
      listAdminComments({
        status: statusFilter,
        limit: COMMENT_REVIEW_PAGE_SIZE,
        offset: page * COMMENT_REVIEW_PAGE_SIZE,
        signal,
      }),
  })
  const reviewMutation = useMutation({
    mutationFn: ({
      comment,
      payload,
    }: {
      comment: AdminCommentItem
      payload: AdminCommentReviewPayload
    }) => {
      const csrfToken = session?.csrfToken
      if (!csrfToken) {
        throw new Error('后台会话已失效')
      }
      if (payload.action === 'delete') {
        return deleteAdminComment(comment.id, csrfToken)
      }
      return reviewAdminComment(comment.id, payload, csrfToken)
    },
    onSuccess: (_, { comment, payload }) => {
      if (
        page > 0 &&
        commentsQuery.data?.items.length === 1 &&
        leavesStatusFilter(statusFilter, comment, payload)
      ) {
        setPage((current) => Math.max(0, current - 1))
      }
      notify(
        ACTION_SUCCESS_LABELS[payload.action],
        payload.action === 'approve' ? 'success' : 'info',
      )
      queryClient.invalidateQueries({ queryKey: ['admin-comments'] })
      queryClient.invalidateQueries({ queryKey: ['public-comments'] })
      queryClient.invalidateQueries({ queryKey: ['public-post'] })
      queryClient.invalidateQueries({ queryKey: ['public-posts'] })
    },
    onError: (caught) => {
      notify(publicErrorMessage(caught, '评论操作失败，请稍后重试。'), 'error')
    },
  })
  const error = commentsQuery.error ?? reviewMutation.error
  const errorMessage = error
    ? publicErrorMessage(error, '评论审核暂时无法同步。')
    : null
  const pendingCommentId = reviewMutation.isPending
    ? reviewMutation.variables?.comment.id ?? null
    : null

  async function runAction(
    comment: AdminCommentItem,
    payload: AdminCommentReviewPayload,
  ) {
    if (payload.action === 'delete') {
      const ok = await confirm({
        title: `删除 ${comment.display_name} 的评论？`,
        description: '删除后该评论将不再展示在对应文章下。',
        confirmLabel: '确认删除',
        cancelLabel: '取消',
        tone: 'danger',
      })
      if (!ok) {
        return
      }
    }
    reviewMutation.mutate({ comment, payload })
  }

  return (
    <div className="admin-flow">
      <section className="admin-heading">
        <span>评论</span>
        <h1>评论审核</h1>
      </section>

      <div className="admin-workspace admin-workspace--comments">
        <section className="admin-panel admin-panel--editor">
          <div className="section-heading">
            <span>
              <MessageSquare size={18} strokeWidth={1.8} aria-hidden="true" />
              评论队列
            </span>
            <small>{commentsQuery.data?.total ?? 0} 条</small>
          </div>
          <div className="admin-tabs" role="tablist" aria-label="评论状态">
            {STATUS_TABS.map((tab) => (
              <button
                aria-selected={statusFilter === tab.value}
                key={tab.value}
                role="tab"
                type="button"
                className={
                  statusFilter === tab.value ? 'admin-tab active' : 'admin-tab'
                }
                onClick={() => {
                  setStatusFilter(tab.value)
                  setPage(0)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {errorMessage ? <p className="form-error">{errorMessage}</p> : null}
          <div className="comment-review-list">
            {commentsQuery.data?.items.length === 0 ? (
              <p className="empty-state">没有需要处理的评论。</p>
            ) : null}
            {commentsQuery.data?.items.map((comment) => {
              const isItemBusy = pendingCommentId === comment.id
              return (
                <article
                  className={
                    isItemBusy
                      ? 'comment-review-item comment-review-item--busy'
                      : 'comment-review-item'
                  }
                  key={comment.id}
                >
                  <header>
                    <strong>{comment.display_name}</strong>
                    <StatusBadge tone={STATUS_TONES[comment.status]}>
                      {STATUS_LABELS[comment.status]}
                    </StatusBadge>
                  </header>
                  <p>{comment.body_text}</p>
                  <footer>
                    <small>
                      {comment.post_title} · #{comment.author_public_id} · 风险{' '}
                      {comment.risk_hash_prefix}
                    </small>
                    <div className="comment-review-actions">
                      {comment.status === 'pending' ? (
                        <>
                          <button
                            className="text-button text-button--sm"
                            disabled={isItemBusy}
                            type="button"
                            onClick={() =>
                              void runAction(comment, { action: 'approve' })
                            }
                          >
                            <Check size={15} strokeWidth={1.8} aria-hidden="true" />
                            通过
                          </button>
                          <button
                            className="text-button text-button--secondary text-button--sm"
                            disabled={isItemBusy}
                            type="button"
                            onClick={() =>
                              void runAction(comment, {
                                action: 'reject',
                                reason_class: 'review_rejected',
                              })
                            }
                          >
                            <X size={15} strokeWidth={1.8} aria-hidden="true" />
                            拒绝
                          </button>
                        </>
                      ) : null}
                      {comment.status !== 'spam' ? (
                        <button
                          className="text-button text-button--ghost text-button--sm"
                          disabled={isItemBusy}
                          type="button"
                          onClick={() =>
                            void runAction(comment, {
                              action: 'spam',
                              reason_class: 'spam',
                            })
                          }
                        >
                          <ShieldAlert
                            size={15}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          垃圾
                        </button>
                      ) : null}
                      <button
                        className="text-button text-button--danger text-button--sm"
                        disabled={isItemBusy}
                        type="button"
                        onClick={() =>
                          void runAction(comment, {
                            action: 'delete',
                            reason_class: 'admin_deleted',
                          })
                        }
                      >
                        <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
                        删除
                      </button>
                    </div>
                  </footer>
                </article>
              )
            })}
          </div>
          <ListPager
            page={page}
            pageSize={COMMENT_REVIEW_PAGE_SIZE}
            totalItems={commentsQuery.data?.total ?? 0}
            isLoading={commentsQuery.isLoading || commentsQuery.isFetching}
            variant="admin"
            onPageChange={setPage}
          />
        </section>
      </div>
    </div>
  )
}
