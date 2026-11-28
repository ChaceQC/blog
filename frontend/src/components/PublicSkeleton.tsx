type PublicSkeletonListProps = {
  count?: number
  variant?: 'post' | 'row' | 'card'
}

export function PublicSkeletonList({
  count = 3,
  variant = 'row',
}: PublicSkeletonListProps) {
  return (
    <div
      aria-busy="true"
      aria-label="内容加载中"
      className={`public-skeleton-list public-skeleton-list--${variant}`}
      role="status"
    >
      {Array.from({ length: count }, (_, index) => (
        <div className={`public-skeleton-item public-skeleton-item--${variant}`} key={index}>
          {variant === 'post' ? (
            <>
              <span className="public-skeleton-block public-skeleton-block--thumb" />
              <div className="public-skeleton-lines">
                <span className="public-skeleton-block public-skeleton-block--eyebrow" />
                <span className="public-skeleton-block public-skeleton-block--title" />
                <span className="public-skeleton-block public-skeleton-block--text" />
                <span className="public-skeleton-block public-skeleton-block--meta" />
              </div>
            </>
          ) : (
            <div className="public-skeleton-lines">
              <span className="public-skeleton-block public-skeleton-block--title" />
              <span className="public-skeleton-block public-skeleton-block--text" />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function PublicArticleSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="文章加载中"
      className="public-article-skeleton"
      role="status"
    >
      <span className="public-skeleton-block public-skeleton-block--eyebrow" />
      <span className="public-skeleton-block public-skeleton-block--hero-title" />
      <span className="public-skeleton-block public-skeleton-block--meta" />
      <div className="public-article-skeleton__body">
        <span className="public-skeleton-block public-skeleton-block--line" />
        <span className="public-skeleton-block public-skeleton-block--line" />
        <span className="public-skeleton-block public-skeleton-block--line-short" />
        <span className="public-skeleton-block public-skeleton-block--line" />
        <span className="public-skeleton-block public-skeleton-block--line-short" />
      </div>
    </div>
  )
}
