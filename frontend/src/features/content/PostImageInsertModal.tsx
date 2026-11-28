import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { AdminModal } from '../../components/AdminModal.tsx'
import { adminFileThumbnailUrl, listAdminFiles } from '../files/adminApi.ts'
import type { AdminFileItem } from '../files/types.ts'

type PostImageInsertModalProps = {
  isOpen: boolean
  onClose: () => void
  onSelect: (file: AdminFileItem) => void
  slug: string
}

const PAGE_SIZE = 12

export function PostImageInsertModal({
  isOpen,
  onClose,
  onSelect,
  slug,
}: PostImageInsertModalProps) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const filesQuery = useQuery({
    queryKey: ['admin-files'],
    queryFn: listAdminFiles,
    enabled: isOpen,
  })
  const imageFiles = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return (filesQuery.data?.items ?? [])
      .filter(
        (file) =>
          file.status === 'active' &&
          file.visibility === 'public' &&
          file.mime_type.startsWith('image/'),
      )
      .filter((file) => {
        if (!keyword) {
          return true
        }
        return (
          file.original_name.toLowerCase().includes(keyword) ||
          file.mime_type.toLowerCase().includes(keyword)
        )
      })
  }, [filesQuery.data?.items, query])

  const pageCount = Math.max(1, Math.ceil(imageFiles.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const visibleFiles = imageFiles.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  )

  return (
    <AdminModal
      className="admin-modal--wide"
      description={
        slug.trim()
          ? `将按 /${slug.trim()} 生成文章图片 Markdown 引用`
          : '请先填写文章 Slug 再插入图片'
      }
      isOpen={isOpen}
      onClose={onClose}
      title="插入素材图片"
    >
      <div className="cover-picker">
        <label className="admin-search cover-picker__search">
          <Search size={16} strokeWidth={1.8} aria-hidden="true" />
          <input
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(0)
            }}
            placeholder="搜索公开图片文件名"
            value={query}
          />
        </label>
        {filesQuery.isError ? (
          <p className="form-error">素材列表暂时无法加载</p>
        ) : null}
        {!filesQuery.isLoading && imageFiles.length === 0 ? (
          <p className="empty-state">
            没有可插入的公开图片，请先在「文件」页上传公开图片。
          </p>
        ) : null}
        <div className="cover-picker__list">
          {visibleFiles.map((file) => (
            <button
              className="cover-picker__item"
              disabled={!slug.trim()}
              key={file.id}
              onClick={() => {
                onSelect(file)
                onClose()
              }}
              type="button"
            >
              <img
                alt=""
                loading="lazy"
                src={adminFileThumbnailUrl(file.id)}
              />
              <span>
                <strong>{file.original_name}</strong>
                <small>
                  #{file.id}
                  {file.width && file.height
                    ? ` · ${file.width} × ${file.height}`
                    : ''}
                </small>
              </span>
            </button>
          ))}
        </div>
        {imageFiles.length > PAGE_SIZE ? (
          <div className="cover-picker__pager">
            <button
              aria-label="上一页素材"
              className="icon-button"
              disabled={safePage === 0}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              type="button"
            >
              <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <span>
              {safePage + 1} / {pageCount}
            </span>
            <button
              aria-label="下一页素材"
              className="icon-button"
              disabled={safePage >= pageCount - 1}
              onClick={() =>
                setPage((current) => Math.min(pageCount - 1, current + 1))
              }
              type="button"
            >
              <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </AdminModal>
  )
}
