import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { ListPager } from '../../components/ListPager.tsx'
import { usePagedItems } from '../../hooks/usePagedItems.ts'
import { compareTaxonomyItems } from './archiveHelpers.ts'
import type { PublicTaxonomyItem } from './types.ts'

const TAXONOMY_VISIBLE_LIMIT = 8
const TAXONOMY_MODAL_THRESHOLD = 18
const TAXONOMY_MODAL_PAGE_SIZE = 16

type TaxonomyFilterGroupProps = {
  activeSlug: string | undefined
  allLabel: string
  allHref: string
  isLoading: boolean
  items: PublicTaxonomyItem[]
  label: string
  buildItemHref: (slug: string) => string
}

export function TaxonomyFilterGroup({
  activeSlug,
  allLabel,
  allHref,
  isLoading,
  items,
  label,
  buildItemHref,
}: TaxonomyFilterGroupProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalPage, setModalPage] = useState(0)
  const sortedItems = [...items].sort(compareTaxonomyItems)
  const useModal = sortedItems.length > TAXONOMY_MODAL_THRESHOLD
  const visibleItems =
    !useModal && isExpanded
      ? sortedItems
      : sortedItems.slice(0, TAXONOMY_VISIBLE_LIMIT)
  const hiddenItems = sortedItems.slice(TAXONOMY_VISIBLE_LIMIT)
  const { safePage: currentModalPage, visibleItems: modalItems } = usePagedItems(
    hiddenItems,
    modalPage,
    TAXONOMY_MODAL_PAGE_SIZE,
  )
  const hiddenActive = hiddenItems.some((item) => item.slug === activeSlug)

  function openModal() {
    setModalPage(0)
    setIsModalOpen(true)
  }

  return (
    <div className="archive-filter-group">
      <span>{label}</span>
      <div className="archive-filter-options">
        <Link
          className={activeSlug ? 'archive-filter-chip' : 'archive-filter-chip is-active'}
          aria-current={!activeSlug ? 'page' : undefined}
          aria-disabled={isLoading}
          to={allHref}
        >
          {allLabel}
        </Link>
        {visibleItems.map((item) => {
          const active = item.slug === activeSlug
          return (
            <Link
              className={
                active
                  ? 'archive-filter-chip is-active'
                  : 'archive-filter-chip'
              }
              aria-current={active ? 'page' : undefined}
              aria-disabled={isLoading}
              key={item.id}
              to={buildItemHref(item.slug)}
            >
              {item.name}
              <small>{item.post_count}</small>
            </Link>
          )
        })}
        {hiddenItems.length > 0 ? (
          useModal ? (
            <button
              aria-label={`查看更多${label}`}
              className={
                hiddenActive
                  ? 'archive-filter-chip archive-filter-more is-active'
                  : 'archive-filter-chip archive-filter-more'
              }
              disabled={isLoading}
              onClick={openModal}
              type="button"
            >
              更多
              <small>+{hiddenItems.length}</small>
            </button>
          ) : (
            <button
              aria-expanded={isExpanded}
              className={
                !isExpanded && hiddenActive
                  ? 'archive-filter-chip archive-filter-more is-active'
                  : 'archive-filter-chip archive-filter-more'
              }
              disabled={isLoading}
              onClick={() => setIsExpanded((current) => !current)}
              type="button"
            >
              {isExpanded ? (
                <>
                  收起
                  <ChevronUp size={14} strokeWidth={1.8} aria-hidden="true" />
                </>
              ) : (
                <>
                  展开
                  <small>+{hiddenItems.length}</small>
                  <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                </>
              )}
            </button>
          )
        ) : null}
      </div>
      {isModalOpen ? (
        <TaxonomyModal
          activeSlug={activeSlug}
          buildItemHref={buildItemHref}
          items={modalItems}
          label={label}
          onClose={() => setIsModalOpen(false)}
          page={currentModalPage}
          pageSize={TAXONOMY_MODAL_PAGE_SIZE}
          setPage={setModalPage}
          totalItems={hiddenItems.length}
        />
      ) : null}
    </div>
  )
}

type TaxonomyModalProps = {
  activeSlug: string | undefined
  buildItemHref: (slug: string) => string
  items: PublicTaxonomyItem[]
  label: string
  onClose: () => void
  page: number
  pageSize: number
  setPage: (page: number) => void
  totalItems: number
}

function TaxonomyModal({
  activeSlug,
  buildItemHref,
  items,
  label,
  onClose,
  page,
  pageSize,
  setPage,
  totalItems,
}: TaxonomyModalProps) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  return createPortal(
    <div
      className="taxonomy-modal-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      role="presentation"
    >
      <div
        aria-labelledby={`taxonomy-modal-${label}`}
        aria-modal="true"
        className="taxonomy-modal"
        role="dialog"
      >
        <div className="taxonomy-modal__header">
          <div>
            <small>MORE</small>
            <h2 id={`taxonomy-modal-${label}`}>更多{label}</h2>
          </div>
          <button
            aria-label="关闭"
            className="icon-button taxonomy-modal__close"
            onClick={onClose}
            type="button"
          >
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <div className="taxonomy-modal__grid">
          {items.map((item) => (
            <Link
              className={
                item.slug === activeSlug
                  ? 'archive-filter-chip taxonomy-modal__chip is-active'
                  : 'archive-filter-chip taxonomy-modal__chip'
              }
              key={item.id}
              onClick={onClose}
              to={buildItemHref(item.slug)}
            >
              {item.name}
              <small>{item.post_count}</small>
            </Link>
          ))}
        </div>
        <ListPager
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          variant="public"
          onPageChange={setPage}
        />
      </div>
    </div>,
    document.body,
  )
}
