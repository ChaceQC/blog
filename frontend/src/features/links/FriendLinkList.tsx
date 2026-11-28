import { type CSSProperties } from 'react'
import { ExternalLink } from 'lucide-react'

import { handleSpotlightMove, useScrollReveal } from '../../hooks/useMotion.ts'
import { DEFAULT_AVATAR_URL } from '../settings/avatar.ts'
import { CachedAvatarImage } from '../settings/CachedAvatarImage.tsx'
import type { FriendLink } from './types.ts'

type FriendLinkListProps = {
  links: FriendLink[]
}

export function FriendLinkList({ links }: FriendLinkListProps) {
  const revealRef = useScrollReveal<HTMLDivElement>([links.length])

  if (links.length === 0) {
    return null
  }

  const groups = groupFriendLinks(links)
  const hasMultipleGroups = groups.length > 1

  if (!hasMultipleGroups) {
    return (
      <div className="friend-link-grid" ref={revealRef}>
        {links.map((link, index) => (
          <FriendLinkCard index={index} key={link.id} link={link} />
        ))}
      </div>
    )
  }

  return (
    <div className="friend-link-groups" ref={revealRef}>
      {groups.map(([groupName, groupLinks]) => (
        <section className="friend-link-group" key={groupName}>
          <h2 className="friend-link-group__title">
            <span>{groupName}</span>
            <small>{groupLinks.length}</small>
          </h2>
          <div className="friend-link-grid">
            {groupLinks.map((link, index) => (
              <FriendLinkCard index={index} key={link.id} link={link} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function FriendLinkCard({ index, link }: { index: number; link: FriendLink }) {
  return (
    <a
      className="friend-link-card spotlight-card reveal-target"
      data-reveal
      href={link.url}
      onPointerMove={handleSpotlightMove}
      rel="noreferrer"
      style={{ '--reveal-delay': `${Math.min(index * 40, 200)}ms` } as CSSProperties}
      target="_blank"
    >
      <CachedAvatarImage
        alt={`${link.name} 的头像`}
        className="friend-link-row__avatar"
        loading="lazy"
        src={link.avatar_url ?? DEFAULT_AVATAR_URL}
      />
      <span className="friend-link-card__body">
        <strong>{link.name}</strong>
        <small>{link.description ?? link.group_name ?? '常去看看'}</small>
      </span>
      <ExternalLink
        className="friend-link-card__icon"
        size={15}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </a>
  )
}

function groupFriendLinks(links: FriendLink[]): Array<[string, FriendLink[]]> {
  const buckets = new Map<string, FriendLink[]>()
  for (const link of links) {
    const key = link.group_name?.trim() || '朋友们'
    const list = buckets.get(key) ?? []
    list.push(link)
    buckets.set(key, list)
  }
  return Array.from(buckets.entries())
}
