import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'

import { publicErrorMessage } from '../../api/client.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { PublicNotice } from '../../components/PublicNotice.tsx'
import { PublicSkeletonList } from '../../components/PublicSkeleton.tsx'
import { usePageSeo } from '../../features/seo/usePageSeo.ts'
import { SiteGrid } from '../../features/sites/SiteGrid.tsx'
import { listPublicSiteItems } from '../../features/sites/api.ts'
import { siteNavTagLabels } from '../../features/sites/siteNavTags.ts'
import type { SiteItem } from '../../features/sites/types.ts'
import { useQueryPage } from '../../hooks/useQueryPage.ts'

const PAGE_SIZE = 30
const pageDescription = '汇总常用工具、个人项目与自建服务入口，方便随时直达。'
const emptySites: SiteItem[] = []

export function SitesPage() {
  const { page, setPage } = useQueryPage()
  const [keyword, setKeyword] = useState('')
  const {
    data: sitesData,
    error: sitesError,
    isError,
    isLoading,
  } = useQuery({
    queryKey: ['public-site-items', page],
    queryFn: ({ signal }) =>
      listPublicSiteItems({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, signal }),
  })
  const sites = sitesData?.items ?? emptySites
  const totalSites = sitesData?.total ?? 0
  const normalizedKeyword = keyword.trim().toLowerCase()
  const filteredSites = useMemo(() => {
    if (!normalizedKeyword) {
      return sites
    }
    return sites.filter((site) => {
      const haystack = [
        site.title,
        site.description ?? '',
        site.group_name ?? '',
        ...siteNavTagLabels(site.tags_json),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(normalizedKeyword)
    })
  }, [normalizedKeyword, sites])
  const sitesErrorMessage = publicErrorMessage(
    sitesError,
    '站点目录暂时不可用。',
  )
  usePageSeo({
    title: '站点目录',
    description: pageDescription,
    path: '/sites',
    keywords: '站点目录,导航,工具入口',
  })

  return (
    <div className="page-flow page-flow--narrow">
      <section className="page-heading page-heading--compact">
        <small>GATEWAYS</small>
        <h1>站点目录</h1>
        <p>{pageDescription}</p>
      </section>
      <section className="content-section">
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>DIRECTORY</small>
            <span>入口</span>
          </div>
          <div className="public-inline-search">
            <Search size={15} strokeWidth={1.8} aria-hidden="true" />
            <input
              aria-label="筛选当前页站点入口"
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="快速筛选名称、分组或标签…"
              type="search"
              value={keyword}
            />
            {keyword ? (
              <button
                aria-label="清除搜索"
                onClick={() => setKeyword('')}
                type="button"
              >
                <X size={14} strokeWidth={1.8} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
        {isError ? (
          <PublicNotice tone="error" message={sitesErrorMessage} />
        ) : null}
        {isLoading ? <PublicSkeletonList count={6} variant="card" /> : null}
        {!isLoading && !isError && totalSites === 0 ? (
          <p className="empty-state">还没有公开入口。</p>
        ) : null}
        {!isLoading && !isError && totalSites > 0 && filteredSites.length === 0 ? (
          <p className="empty-state">当前页没有匹配「{keyword.trim()}」的入口。</p>
        ) : null}
        <SiteGrid sites={filteredSites} />
        <ListPager
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={totalSites}
          isLoading={isLoading}
          onPageChange={setPage}
        />
      </section>
    </div>
  )
}
