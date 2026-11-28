import { type CSSProperties } from 'react'
import { Clock3, Eye, Heart, MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'

import { handlePaperWetMove, useScrollReveal } from '../../hooks/useMotion.ts'
import {
  formatPostDate,
  formatPostWordCount,
  getReadingMinutes,
  postCoverUrl,
} from './postMeta.ts'
import type { PublicPostItem } from './types.ts'

type PostListProps = {
  posts: PublicPostItem[]
  startIndex?: number
  categorySlugByName?: Map<string, string>
  tagSlugByName?: Map<string, string>
}

const HIDDEN_PUBLIC_TAXONOMY_LABELS = new Set(['定时发布'])

export function PostList({
  posts,
  startIndex = 0,
  categorySlugByName,
  tagSlugByName,
}: PostListProps) {
  const revealRef = useScrollReveal<HTMLDivElement>([posts.length, startIndex])

  return (
    <div className="post-list" ref={revealRef}>
      {posts.map((post, index) => {
        const categories = publicTaxonomyLabels(post.category_names)
        const tags = publicTaxonomyLabels(post.tag_names)

        return (
          <article
            className="post-row reveal-target"
            data-reveal
            key={post.id}
            style={{ '--reveal-delay': `${Math.min(index * 45, 225)}ms` } as CSSProperties}
          >
            <span className="post-row__index">
              {String(startIndex + index + 1).padStart(2, '0')}
            </span>
            <div
              className="post-row__cover paper-print-frame"
              aria-hidden="true"
              onPointerMove={handlePaperWetMove}
            >
              <img
                alt=""
                loading="lazy"
                src={postCoverUrl(post)}
              />
            </div>
            <div className="post-row__body">
              <div className="post-row__meta">
                <time className="post-row__date">
                  {formatPostDate(post.published_at)}
                </time>
                {categories.length > 0 ? (
                  <div className="post-categories" aria-label="分类">
                    {categories.slice(0, 2).map((category) => {
                      const slug = categorySlugByName?.get(category)
                      return slug ? (
                        <Link
                          className="post-category-link"
                          key={category}
                          to={`/categories/${slug}`}
                        >
                          {category}
                        </Link>
                      ) : (
                        <span key={category}>{category}</span>
                      )
                    })}
                  </div>
                ) : null}
              </div>
              <h2>
                <Link className="post-row__title-link" to={`/posts/${post.slug}`}>
                  {post.title}
                </Link>
              </h2>
              <p>{post.summary ?? post.seo_description ?? '这篇文章暂时没有摘要。'}</p>
              {tags.length > 0 ? (
                <div className="post-taxonomy" aria-label="标签">
                  {tags.slice(0, 5).map((tag) => {
                    const slug = tagSlugByName?.get(tag)
                    return slug ? (
                      <Link
                        className="post-taxonomy__link"
                        key={tag}
                        to={`/tags/${slug}`}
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
              <div className="post-row__footer">
                <span className="post-row__stats">
                  <span>
                    <Clock3 size={14} strokeWidth={1.8} aria-hidden="true" />
                    {getReadingMinutes(post.word_count)} 分钟
                  </span>
                  <span>{formatPostWordCount(post.word_count)}</span>
                  <span className="post-stat" aria-label={`浏览 ${post.view_count}`}>
                    <Eye size={14} strokeWidth={1.8} aria-hidden="true" />
                    {post.view_count}
                  </span>
                  <span className="post-stat" aria-label={`点赞 ${post.like_count}`}>
                    <Heart size={14} strokeWidth={1.8} aria-hidden="true" />
                    {post.like_count}
                  </span>
                  {post.comment_count > 0 ? (
                    <span className="post-stat" aria-label={`评论 ${post.comment_count}`}>
                      <MessageCircle size={14} strokeWidth={1.8} aria-hidden="true" />
                      {post.comment_count}
                    </span>
                  ) : null}
                </span>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function publicTaxonomyLabels(labels: string[]) {
  return labels.filter((label) => !HIDDEN_PUBLIC_TAXONOMY_LABELS.has(label))
}
