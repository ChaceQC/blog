import { type CSSProperties } from 'react'
import { ArrowUpRight, Globe } from 'lucide-react'

import { handleSpotlightMove, useScrollReveal } from '../../hooks/useMotion.ts'
import { publicSiteItemVisitUrl } from './api.ts'
import { siteNavTagLabels } from './siteNavTags.ts'
import type { SiteItem } from './types.ts'

type SiteGridProps = {
  sites: SiteItem[]
}

export function SiteGrid({ sites }: SiteGridProps) {
  const revealRef = useScrollReveal<HTMLDivElement>([sites.length])

  if (sites.length === 0) {
    return null
  }

  const groups = groupSites(sites)
  const hasMultipleGroups = groups.length > 1

  if (!hasMultipleGroups) {
    return (
      <div className="site-grid" ref={revealRef}>
        {sites.map((site, index) => (
          <SiteTile index={index} key={site.id} site={site} />
        ))}
      </div>
    )
  }

  return (
    <div className="site-groups" ref={revealRef}>
      {groups.map(([groupName, groupSitesList]) => (
        <section className="site-group" key={groupName}>
          <h2 className="site-group__title">
            <span>{groupName}</span>
            <small>{groupSitesList.length}</small>
          </h2>
          <div className="site-grid">
            {groupSitesList.map((site, index) => (
              <SiteTile index={index} key={site.id} site={site} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function SiteTile({ index, site }: { index: number; site: SiteItem }) {
  const tags = siteNavTagLabels(site.tags_json)

  return (
    <a
      className="site-tile spotlight-card reveal-target"
      data-reveal
      href={publicSiteItemVisitUrl(site.id)}
      onPointerMove={handleSpotlightMove}
      rel={site.open_target === 'blank' ? 'noreferrer' : undefined}
      style={{ '--reveal-delay': `${Math.min(index * 40, 200)}ms` } as CSSProperties}
      target={site.open_target === 'blank' ? '_blank' : '_self'}
    >
      <div className="site-tile__head">
        {site.icon_url ? (
          <img
            alt=""
            className="site-tile__icon"
            loading="lazy"
            src={site.icon_url}
          />
        ) : (
          <span className="site-tile__icon site-tile__icon--fallback" aria-hidden="true">
            <Globe size={16} strokeWidth={1.7} />
          </span>
        )}
        <span>
          <strong>{site.title}</strong>
          <small>{site.group_name ?? site.group_slug ?? '入口'}</small>
        </span>
      </div>
      <p>{site.description ?? '常用站点入口'}</p>
      {tags.length > 0 ? (
        <div className="site-tile__tags">
          {tags.slice(0, 4).map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      ) : null}
      <ArrowUpRight
        className="site-tile__arrow"
        size={16}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </a>
  )
}

function groupSites(sites: SiteItem[]): Array<[string, SiteItem[]]> {
  const buckets = new Map<string, SiteItem[]>()
  for (const site of sites) {
    const key = site.group_name?.trim() || site.group_slug?.trim() || '常用入口'
    const list = buckets.get(key) ?? []
    list.push(site)
    buckets.set(key, list)
  }
  return Array.from(buckets.entries())
}
