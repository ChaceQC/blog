import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, Copy, Plus, X } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { publicErrorMessage } from '../../api/client.ts'
import { CinnabarSeal } from '../../components/CinnabarSeal.tsx'
import { ListPager } from '../../components/ListPager.tsx'
import { PublicNotice } from '../../components/PublicNotice.tsx'
import { PublicSkeletonList } from '../../components/PublicSkeleton.tsx'
import { FriendLinkList } from '../../features/links/FriendLinkList.tsx'
import {
  listPublicFriendLinks,
  submitPublicFriendLinkApplication,
} from '../../features/links/api.ts'
import type { FriendLink } from '../../features/links/types.ts'
import { usePageSeo } from '../../features/seo/usePageSeo.ts'
import { getPublicSiteProfile } from '../../features/settings/api.ts'
import { extractOriginalAvatarUrl } from '../../features/settings/avatar.ts'
import { siteSettings } from '../../features/settings/siteSettings.ts'
import { useQueryPage } from '../../hooks/useQueryPage.ts'
import { nullableText } from '../../utils/formText.ts'

const PAGE_SIZE = 24
const pageDescription = '收集同行朋友们的独立博客与个人站点，欢迎交换友链。'
const emptyLinks: FriendLink[] = []
const emptyApplicationForm = {
  name: '',
  url: '',
  avatarUrl: '',
  description: '',
  rssUrl: '',
}

export function LinksPage() {
  const { page, setPage } = useQueryPage()
  const [applicationForm, setApplicationForm] = useState(emptyApplicationForm)
  const [applicationNotice, setApplicationNotice] = useState<{
    tone: 'success' | 'error'
    message: string
  } | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const { data: siteProfile } = useQuery({
    queryKey: ['public-site-profile'],
    queryFn: ({ signal }) => getPublicSiteProfile({ signal }),
  })
  const {
    data: linksData,
    error: linksError,
    isError,
    isLoading,
  } = useQuery({
    queryKey: ['public-friend-links', page],
    queryFn: ({ signal }) =>
      listPublicFriendLinks({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, signal }),
  })
  const links = linksData?.items ?? emptyLinks
  const totalLinks = linksData?.total ?? 0
  const applicationMutation = useMutation({
    mutationFn: submitPublicFriendLinkApplication,
    onSuccess: () => {
      setApplicationForm(emptyApplicationForm)
      setModalError(null)
      setIsModalOpen(false)
      setApplicationNotice({
        tone: 'success',
        message: '申请已提交，审核通过后会显示在这里。',
      })
    },
    onError: (error) => {
      setModalError(
        publicErrorMessage(error, '申请提交失败，请检查表单内容后重试。'),
      )
    },
  })
  const linksErrorMessage = publicErrorMessage(
    linksError,
    '友链暂时不可用。',
  )
  const siteOrigin =
    typeof window !== 'undefined' ? window.location.origin : ''
  const siteTitle = siteProfile?.title ?? siteSettings.title
  const siteDescription = siteProfile?.description ?? siteSettings.description
  const rawAvatar = extractOriginalAvatarUrl(
    siteProfile?.avatar_url ?? siteSettings.avatarUrl,
  )
  const absoluteAvatar =
    /^https?:\/\//i.test(rawAvatar) || !siteOrigin
      ? rawAvatar
      : `${siteOrigin}${rawAvatar.startsWith('/') ? '' : '/'}${rawAvatar}`
  const siteCardFields = [
    { key: 'title', label: '名称', value: siteTitle },
    { key: 'url', label: '地址', value: siteOrigin || '/' },
    { key: 'avatar', label: '头像', value: absoluteAvatar },
    { key: 'desc', label: '简介', value: siteDescription },
  ]

  useEffect(() => {
    if (!isModalOpen) {
      return
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !applicationMutation.isPending) {
        setIsModalOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [applicationMutation.isPending, isModalOpen])

  usePageSeo({
    title: '友链',
    description: pageDescription,
    path: '/links',
    keywords: '友链,个人站点,博客',
  })

  async function copyField(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1600)
    } catch {
      // 剪贴板不可用时静默忽略
    }
  }

  return (
    <div className="page-flow page-flow--narrow">
      <section className="page-heading page-heading--compact">
        <small>FRIENDS</small>
        <h1>友链</h1>
        <p>{pageDescription}</p>
      </section>
      <section className="content-section">
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>BOOKMARKS</small>
            <span>朋友们</span>
          </div>
          <small className="section-heading__meta">
            {isLoading ? '加载中…' : `共 ${totalLinks} 位`}
          </small>
        </div>
        {isError ? (
          <PublicNotice tone="error" message={linksErrorMessage} />
        ) : null}
        {isLoading ? <PublicSkeletonList count={4} variant="card" /> : null}
        {!isLoading && !isError && totalLinks === 0 ? (
          <p className="empty-state">还没有公开友链。</p>
        ) : null}
        <FriendLinkList links={links} />
        <ListPager
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={totalLinks}
          isLoading={isLoading}
          onPageChange={setPage}
        />
      </section>

      <section className="content-section exchange-section">
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>EXCHANGE</small>
            <span>交换友链</span>
          </div>
          <button
            className="text-button"
            onClick={() => {
              setModalError(null)
              setIsModalOpen(true)
            }}
            type="button"
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            申请友链
          </button>
        </div>

        <div className="site-exchange-card" aria-label="本站友链信息">
          <CinnabarSeal
            className="site-exchange-card__seal"
            glyph="友"
            size={32}
            stamped={false}
            tilt={-6}
            title="友链名片"
            variant="solid"
          />
          <div className="site-exchange-card__head">
            <strong>本站信息</strong>
            <small>欢迎先将本站加入友链，点击单项即可复制</small>
          </div>
          <dl className="site-exchange-card__list">
            {siteCardFields.map((field) => (
              <div className="site-exchange-card__row" key={field.key}>
                <dt>{field.label}</dt>
                <dd title={field.value}>{field.value}</dd>
                <button
                  aria-label={`复制${field.label}`}
                  className={
                    copiedKey === field.key
                      ? 'site-exchange-card__copy is-copied'
                      : 'site-exchange-card__copy'
                  }
                  onClick={() => void copyField(field.key, field.value)}
                  type="button"
                >
                  {copiedKey === field.key ? (
                    <Check
                      className="copy-pop-icon"
                      size={14}
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                  )}
                  <span>{copiedKey === field.key ? '已复制' : '复制'}</span>
                </button>
              </div>
            ))}
          </dl>
        </div>

        {applicationNotice ? (
          <PublicNotice
            message={applicationNotice.message}
            onDismiss={() => setApplicationNotice(null)}
            tone={applicationNotice.tone}
          />
        ) : null}
      </section>

      {isModalOpen
        ? createPortal(
            <div
              className="taxonomy-modal-overlay"
              onClick={(event) => {
                if (
                  event.target === event.currentTarget &&
                  !applicationMutation.isPending
                ) {
                  setIsModalOpen(false)
                }
              }}
              role="presentation"
            >
              <div
                aria-labelledby="friend-link-apply-title"
                aria-modal="true"
                className="taxonomy-modal friend-link-apply-modal"
                role="dialog"
              >
                <div className="taxonomy-modal__header">
                  <div>
                    <small>EXCHANGE</small>
                    <h2 id="friend-link-apply-title">申请交换友链</h2>
                  </div>
                  <button
                    aria-label="关闭"
                    className="icon-button taxonomy-modal__close"
                    disabled={applicationMutation.isPending}
                    onClick={() => setIsModalOpen(false)}
                    type="button"
                  >
                    <X size={18} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
                {modalError ? (
                  <PublicNotice
                    message={modalError}
                    onDismiss={() => setModalError(null)}
                    tone="error"
                  />
                ) : null}
                <form
                  className="public-application-form public-application-form--modal"
                  onSubmit={handleSubmitApplication}
                >
                  <label>
                    <span>站点名称 <em className="field-required">*</em></span>
                    <input
                      autoFocus
                      required
                      maxLength={100}
                      placeholder="例如：静默书房"
                      value={applicationForm.name}
                      onChange={(event) =>
                        updateApplicationForm('name', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>站点 URL <em className="field-required">*</em></span>
                    <input
                      required
                      type="url"
                      maxLength={1000}
                      placeholder="https://example.com"
                      value={applicationForm.url}
                      onChange={(event) =>
                        updateApplicationForm('url', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>头像 URL <small className="field-optional">选填</small></span>
                    <input
                      type="url"
                      maxLength={1000}
                      placeholder="https://example.com/avatar.png"
                      value={applicationForm.avatarUrl}
                      onChange={(event) =>
                        updateApplicationForm('avatarUrl', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>RSS URL <small className="field-optional">选填</small></span>
                    <input
                      type="url"
                      maxLength={1000}
                      placeholder="https://example.com/rss.xml"
                      value={applicationForm.rssUrl}
                      onChange={(event) =>
                        updateApplicationForm('rssUrl', event.target.value)
                      }
                    />
                  </label>
                  <label className="public-application-form__wide">
                    <span>一句话简介 <small className="field-optional">选填</small></span>
                    <textarea
                      maxLength={255}
                      placeholder="简单介绍一下你的站点和常写的内容"
                      rows={3}
                      value={applicationForm.description}
                      onChange={(event) =>
                        updateApplicationForm('description', event.target.value)
                      }
                    />
                  </label>
                  <div className="public-application-form__actions">
                    <small>提交后会进入审核，通过即自动展示。</small>
                    <div className="public-application-form__buttons">
                      <button
                        className="text-button text-button--secondary"
                        disabled={applicationMutation.isPending}
                        onClick={() => setIsModalOpen(false)}
                        type="button"
                      >
                        取消
                      </button>
                      <button
                        className="public-application-form__submit"
                        disabled={applicationMutation.isPending}
                        type="submit"
                      >
                        {applicationMutation.isPending ? '提交中…' : '提交申请'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )

  function updateApplicationForm(
    field: keyof typeof emptyApplicationForm,
    value: string,
  ) {
    setApplicationForm((current) => ({ ...current, [field]: value }))
  }

  function handleSubmitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setModalError(null)
    setApplicationNotice(null)
    applicationMutation.mutate({
      name: applicationForm.name.trim(),
      url: applicationForm.url.trim(),
      avatar_url: nullableText(applicationForm.avatarUrl),
      description: nullableText(applicationForm.description),
      rss_url: nullableText(applicationForm.rssUrl),
    })
  }
}
