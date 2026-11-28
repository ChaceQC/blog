import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Link } from 'react-router-dom'

import { publicErrorMessage } from '../../api/client.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { PublicNotice } from '../../components/PublicNotice.tsx'
import { PublicSkeletonList } from '../../components/PublicSkeleton.tsx'
import { useQueryPage } from '../../hooks/useQueryPage.ts'
import { usePageSeo } from '../seo/usePageSeo.ts'
import {
  getPublicCategory,
  getPublicTag,
  listPublicCategories,
  listPublicPosts,
  listPublicTags,
} from './api.ts'
import {
  archiveHeading,
  archiveSeoPath,
  filterLabel,
  pageDescription,
  type TaxonomyScope,
} from './archiveHelpers.ts'
import { PostList } from './PostList.tsx'
import { TaxonomyFilterGroup } from './TaxonomyFilters.tsx'

const PAGE_SIZE = 8

type PublicPostArchivePageProps = {
  taxonomy?: TaxonomyScope
}

export function PublicPostArchivePage({ taxonomy }: PublicPostArchivePageProps) {
  const { page, searchParams, setPage } = useQueryPage()
  const queryCategorySlug = searchParams.get('category') ?? undefined
  const queryTagSlug = searchParams.get('tag') ?? undefined
  const categorySlug =
    taxonomy?.kind === 'category' ? taxonomy.slug : queryCategorySlug
  const tagSlug = taxonomy?.kind === 'tag' ? taxonomy.slug : queryTagSlug

  const categoriesQuery = useQuery({
    queryKey: ['public-categories', 'archive'],
    queryFn: ({ signal }) => listPublicCategories({ limit: 100, signal }),
  })
  const tagsQuery = useQuery({
    queryKey: ['public-tags', 'archive'],
    queryFn: ({ signal }) => listPublicTags({ limit: 100, signal }),
  })
  const categoryDetailQuery = useQuery({
    queryKey: ['public-category', categorySlug],
    queryFn: ({ signal }) => getPublicCategory(categorySlug ?? '', { signal }),
    enabled: taxonomy?.kind === 'category' && Boolean(categorySlug),
  })
  const tagDetailQuery = useQuery({
    queryKey: ['public-tag', tagSlug],
    queryFn: ({ signal }) => getPublicTag(tagSlug ?? '', { signal }),
    enabled: taxonomy?.kind === 'tag' && Boolean(tagSlug),
  })
  const postsQuery = useQuery({
    queryKey: ['public-posts', 'archive', page, categorySlug, tagSlug],
    queryFn: ({ signal }) =>
      listPublicPosts({
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        categorySlug,
        tagSlug,
        signal,
      }),
  })

  const posts = postsQuery.data?.items ?? []
  const totalPosts = postsQuery.data?.total ?? 0
  const categories = useMemo(
    () => categoriesQuery.data?.items ?? [],
    [categoriesQuery.data?.items],
  )
  const tags = useMemo(() => tagsQuery.data?.items ?? [], [tagsQuery.data?.items])
  const categorySlugByName = useMemo(
    () => new Map(categories.map((item) => [item.name, item.slug])),
    [categories],
  )
  const tagSlugByName = useMemo(
    () => new Map(tags.map((item) => [item.name, item.slug])),
    [tags],
  )
  const activeCategory =
    categoryDetailQuery.data ??
    categories.find((item) => item.slug === categorySlug)
  const activeTag =
    tagDetailQuery.data ?? tags.find((item) => item.slug === tagSlug)
  const activeFilterLabel = filterLabel(
    activeCategory,
    activeTag,
    categorySlug,
    tagSlug,
  )
  const hasActiveFilter = Boolean(categorySlug || tagSlug)
  const heading = archiveHeading(taxonomy, activeFilterLabel)
  const seoPath = archiveSeoPath(taxonomy, searchParams)
  const taxonomyMissing =
    categoryDetailQuery.isError || tagDetailQuery.isError
  const taxonomyErrorMessage = publicErrorMessage(
    categoriesQuery.error ?? tagsQuery.error,
    '分类或标签暂时不可用。',
  )
  const taxonomyDetailErrorMessage = publicErrorMessage(
    categoryDetailQuery.error ?? tagDetailQuery.error,
    '这个归档入口暂时不存在。',
  )
  const postsErrorMessage = publicErrorMessage(
    postsQuery.error,
    '文章服务暂时不可用。',
  )

  usePageSeo({
    title: heading.title,
    description: pageDescription,
    path: seoPath,
    keywords: '文章,写作,博客,分类,标签',
  })

  const buildFilterHref = (
    nextCategory: string | undefined,
    nextTag: string | undefined,
  ) => {
    if (nextCategory && !nextTag) {
      return `/categories/${nextCategory}`
    }
    if (!nextCategory && nextTag) {
      return `/tags/${nextTag}`
    }
    if (nextCategory && nextTag) {
      const params = new URLSearchParams()
      params.set('category', nextCategory)
      params.set('tag', nextTag)
      return `/posts?${params.toString()}`
    }
    return '/posts'
  }

  return (
    <div className="page-flow page-flow--narrow">
      <section className="page-heading page-heading--compact">
        <small>{heading.eyebrow}</small>
        <h1>{heading.title}</h1>
        <p>{heading.description}</p>
      </section>
      <section className="content-section">
        <div className="archive-filter-panel" aria-label="文章归档筛选">
          <div className="archive-filter-panel__top">
            <div className="section-heading--stacked">
              <small>FILTER</small>
              <span>归档筛选</span>
            </div>
            {hasActiveFilter ? (
              <Link className="archive-filter-clear" to="/posts">
                <X size={13} strokeWidth={1.9} aria-hidden="true" />
                清除筛选（{activeFilterLabel}）
              </Link>
            ) : null}
          </div>
          <TaxonomyFilterGroup
            activeSlug={categorySlug}
            allHref={buildFilterHref(undefined, tagSlug)}
            allLabel="全部分类"
            buildItemHref={(slug) => buildFilterHref(slug, tagSlug)}
            isLoading={categoriesQuery.isLoading}
            items={categories}
            label="分类"
          />
          <TaxonomyFilterGroup
            activeSlug={tagSlug}
            allHref={buildFilterHref(categorySlug, undefined)}
            allLabel="全部标签"
            buildItemHref={(slug) => buildFilterHref(categorySlug, slug)}
            isLoading={tagsQuery.isLoading}
            items={tags}
            label="标签"
          />
          {categoriesQuery.isError || tagsQuery.isError ? (
            <PublicNotice tone="error" message={taxonomyErrorMessage} />
          ) : null}
        </div>
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>WRITING</small>
            <span>文稿</span>
          </div>
          <small className="section-heading__meta">
            {postsQuery.isLoading
              ? '加载中…'
              : `共 ${totalPosts} 篇 · 第 ${page + 1} 页`}
          </small>
        </div>
        {taxonomyMissing ? (
          <PublicNotice tone="error" message={taxonomyDetailErrorMessage} />
        ) : null}
        {postsQuery.isError ? (
          <PublicNotice tone="error" message={postsErrorMessage} />
        ) : null}
        {postsQuery.isLoading ? (
          <PublicSkeletonList count={4} variant="post" />
        ) : null}
        {!postsQuery.isLoading && !postsQuery.isError && posts.length === 0 ? (
          <p className="empty-state">
            {activeFilterLabel === '全部文章'
              ? '还没有公开发布的文章。'
              : '没有找到符合筛选条件的文章。'}
          </p>
        ) : null}
        {posts.length > 0 ? (
          <PostList
            categorySlugByName={categorySlugByName}
            posts={posts}
            startIndex={page * PAGE_SIZE}
            tagSlugByName={tagSlugByName}
          />
        ) : null}
        <ListPager
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={totalPosts}
          isLoading={postsQuery.isLoading}
          onPageChange={setPage}
        />
      </section>
    </div>
  )
}
