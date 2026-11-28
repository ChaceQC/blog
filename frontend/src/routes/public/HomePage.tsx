import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  GitBranch,
  Link2,
  Mail,
  Rss,
  Video,
} from 'lucide-react'
import { type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { publicErrorMessage } from '../../api/client.ts'
import { CinnabarSeal } from '../../components/CinnabarSeal.tsx'
import { PublicNotice } from '../../components/PublicNotice.tsx'
import { PublicSkeletonList } from '../../components/PublicSkeleton.tsx'
import { handleSpotlightMove, useScrollReveal } from '../../hooks/useMotion.ts'
import { listPublicPosts } from '../../features/posts/api.ts'
import {
  formatPostDate,
  formatRelativePostDate,
  getReadingMinutes,
} from '../../features/posts/postMeta.ts'
import { usePageSeo } from '../../features/seo/usePageSeo.ts'
import { getPublicSiteProfile } from '../../features/settings/api.ts'
import { CachedAvatarImage } from '../../features/settings/CachedAvatarImage.tsx'
import { siteSettings } from '../../features/settings/siteSettings.ts'
import {
  listPublicSiteItems,
  publicSiteItemVisitUrl,
} from '../../features/sites/api.ts'

export function HomePage() {
  const {
    data: postsData,
    error: postsError,
    isError: isPostsError,
    isLoading: isPostsLoading,
  } = useQuery({
    queryKey: ['public-posts', 'home'],
    queryFn: ({ signal }) => listPublicPosts({ limit: 5, signal }),
  })
  const {
    data: sitesData,
    error: sitesError,
    isError: isSitesError,
    isLoading: isSitesLoading,
  } = useQuery({
    queryKey: ['public-site-items', 'home'],
    queryFn: ({ signal }) => listPublicSiteItems({ limit: 6, signal }),
  })
  const { data: siteProfile } = useQuery({
    queryKey: ['public-site-profile'],
    queryFn: ({ signal }) => getPublicSiteProfile({ signal }),
  })
  const profile = siteProfile
    ? {
        title: siteProfile.title,
        owner: siteProfile.owner,
        avatarUrl: siteProfile.avatar_url,
        description: siteProfile.description,
        quote: siteProfile.quote,
        musings:
          (siteProfile.musings ?? []).length > 0
            ? siteProfile.musings
            : siteSettings.musings,
        socialLinks:
          (siteProfile.social_links ?? []).length > 0
            ? siteProfile.social_links
            : siteSettings.socialLinks,
      }
    : siteSettings
  const featuredPosts = postsData?.items ?? []
  const featuredSites = sitesData?.items ?? []
  const latestPost = featuredPosts[0] ?? null
  const revealRef = useScrollReveal<HTMLDivElement>([
    featuredPosts.length,
    featuredSites.length,
    profile.musings.length,
  ])
  const postsErrorMessage = publicErrorMessage(
    postsError,
    '文章服务暂时不可用。',
  )
  const sitesErrorMessage = publicErrorMessage(
    sitesError,
    '站点目录暂时不可用。',
  )
  const heroStats = [
    `${postsData?.total ?? featuredPosts.length} 篇文章`,
    `${sitesData?.total ?? featuredSites.length} 个入口`,
    `${profile.musings.length} 则碎念`,
  ]
  usePageSeo({
    title: profile.title,
    description: profile.description,
    path: '/',
    imageUrl: profile.avatarUrl,
    siteName: profile.title,
  })

  return (
    <div className="page-flow page-flow--home" ref={revealRef}>
      <section className="hero-section">
        <div className="hero-identity">
          <CachedAvatarImage
            className="hero-avatar"
            src={profile.avatarUrl}
            alt={`${profile.owner} 的头像`}
          />
          <span className="hero-eyebrow-row">
            <span className="hero-eyebrow">{profile.title} · {profile.owner}</span>
            <CinnabarSeal
              className="hero-eyebrow-seal"
              glyph={Array.from(profile.owner || profile.title)[0] ?? '余'}
              size={22}
              stamped={false}
              tilt={-6}
              title={profile.owner}
              variant="outline"
            />
          </span>
          <h1>{profile.description}</h1>
          <p className="hero-quote">{profile.quote}</p>
          <div className="hero-actions">
            <Link className="text-button" to="/posts">
              <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
              开始阅读
            </Link>
            {latestPost ? (
              <Link
                className="text-button text-button--secondary"
                to={`/posts/${latestPost.slug}`}
              >
                最新一篇：{truncateText(latestPost.title, 18)}
                <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
          <div className="hero-meta-row">
            <small className="hero-stats">{heroStats.join(' · ')}</small>
            <div className="social-strip" aria-label="社交链接">
              {profile.socialLinks.map((link) => {
                const Icon = resolveSocialIcon(link)
                const isExternal = /^https?:\/\//.test(link.url)

                return (
                  <a
                    href={link.url}
                    key={`${link.label}-${link.url}`}
                    rel={isExternal ? 'noreferrer' : undefined}
                    target={isExternal ? '_blank' : undefined}
                    title={link.label}
                  >
                    <Icon size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span className="sr-only">{link.label}</span>
                  </a>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="home-board">
        <section className="content-section recent-section">
          <div className="section-heading">
            <div className="section-heading--stacked">
              <small>RECENT WRITING</small>
              <span>近期笔墨</span>
            </div>
            <Link className="timeline-link" to="/posts">
              全部文章
              <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          </div>
          <div className="recent-list" data-reveal>
            {featuredPosts.map((post, index) => (
              <Link
                className="recent-item reveal-target"
                data-reveal
                style={
                  { '--reveal-delay': `${Math.min(index * 55, 220)}ms` } as CSSProperties
                }
                to={`/posts/${post.slug}`}
                key={post.id}
              >
                <span className="recent-item__index">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="recent-item__body">
                  <span className="recent-item__meta">
                    {formatPostDate(post.published_at)} · 约 {getReadingMinutes(post.word_count)} 分钟
                  </span>
                  <strong>{post.title}</strong>
                  <small>{post.summary ?? post.seo_description ?? '暂无摘要'}</small>
                </span>
                <time>{formatRelativePostDate(post.published_at)}</time>
              </Link>
            ))}
            {isPostsLoading ? <PublicSkeletonList count={3} variant="row" /> : null}
            {isPostsError ? (
              <PublicNotice tone="error" message={postsErrorMessage} />
            ) : null}
            {!isPostsLoading && !isPostsError && featuredPosts.length === 0 ? (
              <p className="empty-state">还没有公开发布的文章。</p>
            ) : null}
          </div>
        </section>

        <aside className="side-column">
          <div className="note-panel reveal-target" data-reveal style={{ '--reveal-delay': '60ms' } as CSSProperties}>
            <div className="section-heading section-heading--stacked">
              <small>MUSINGS</small>
              <span>碎念</span>
            </div>
            <div className="musing-list">
              {profile.musings.slice(0, 3).map((musing, index) => (
                <div className="musing-item" key={`${musing.content}-${index}`}>
                  <p>{musing.content}</p>
                  {musing.date ? <small>{musing.date}</small> : null}
                </div>
              ))}
            </div>
          </div>

          <div className="note-panel note-panel--letter reveal-target" data-reveal style={{ '--reveal-delay': '130ms' } as CSSProperties}>
            <CinnabarSeal
              className="note-panel--letter__seal"
              glyph="信"
              size={30}
              stamped={false}
              tilt={-7}
              title="书信与友链"
              variant="solid"
            />
            <div className="section-heading section-heading--stacked">
              <small>LETTERS</small>
              <span>来信与友链</span>
            </div>
            <p>如果你也在长期维护一个个人站点，欢迎来这里交换友链。</p>
            <Link className="inline-link" to="/links">
              <Mail size={15} strokeWidth={1.8} aria-hidden="true" />
              逛逛友链
            </Link>
          </div>
        </aside>
      </div>

      <section className="content-section home-gateways">
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>GATEWAYS</small>
            <span>常用入口</span>
          </div>
          <Link className="timeline-link" to="/sites">
            打开完整目录
            <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>
        <div className="gateway-list">
          {featuredSites.map((site, index) => (
            <a
              className="spotlight-card reveal-target"
              data-reveal
              href={publicSiteItemVisitUrl(site.id)}
              key={site.id}
              onPointerMove={handleSpotlightMove}
              rel={site.open_target === 'blank' ? 'noreferrer' : undefined}
              style={
                { '--reveal-delay': `${Math.min(index * 45, 225)}ms` } as CSSProperties
              }
              target={site.open_target === 'blank' ? '_blank' : '_self'}
            >
              <span className="gateway-card__body">
                <strong>{site.title}</strong>
                <small>{site.description ?? site.group_name ?? '常用入口'}</small>
              </span>
              <ArrowUpRight size={16} strokeWidth={1.7} aria-hidden="true" />
            </a>
          ))}
          {isSitesLoading ? <PublicSkeletonList count={3} variant="card" /> : null}
          {isSitesError ? (
            <PublicNotice tone="error" message={sitesErrorMessage} />
          ) : null}
          {!isSitesLoading && !isSitesError && featuredSites.length === 0 ? (
            <p className="empty-state">还没有公开入口。</p>
          ) : null}
        </div>
      </section>
    </div>
  )
}

function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text)
  return chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : text
}

type SocialLinkLike = {
  label: string
  url: string
}

function resolveSocialIcon(link: SocialLinkLike) {
  const signal = `${link.label} ${link.url}`.toLowerCase()

  if (signal.includes('github')) {
    return GitBranch
  }
  if (
    signal.includes('rss') ||
    signal.includes('feed') ||
    signal.includes('/atom')
  ) {
    return Rss
  }
  if (signal.includes('mail') || signal.includes('@')) {
    return Mail
  }
  if (
    signal.includes('bilibili') ||
    signal.includes('youtube') ||
    signal.includes('video')
  ) {
    return Video
  }
  return Link2
}
