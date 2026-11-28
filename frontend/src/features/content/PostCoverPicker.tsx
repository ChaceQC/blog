import { useQuery } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Search,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { AdminModal } from '../../components/AdminModal.tsx'
import { adminFileThumbnailUrl, listAdminFiles } from '../files/adminApi.ts'
import type { AdminFileItem } from '../files/types.ts'

type PostCoverPickerProps = {
  value: number | null
  onChange: (value: number | null) => void
  disabled?: boolean
}

const coverPageSize = 12

export function PostCoverPicker({
  value,
  onChange,
  disabled = false,
}: PostCoverPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const filesQuery = useQuery({
    queryKey: ['admin-files'],
    queryFn: listAdminFiles,
  })
  const allCoverImages = useMemo(
    () => (filesQuery.data?.items ?? []).filter(isCoverCandidate),
    [filesQuery.data?.items],
  )
  const filteredImages = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) {
      return allCoverImages
    }
    return allCoverImages.filter(
      (file) =>
        file.original_name.toLowerCase().includes(keyword) ||
        file.mime_type.toLowerCase().includes(keyword),
    )
  }, [allCoverImages, query])
  const pageCount = Math.max(1, Math.ceil(filteredImages.length / coverPageSize))
  const safePage = Math.min(page, pageCount - 1)
  const visibleFiles = filteredImages.slice(
    safePage * coverPageSize,
    safePage * coverPageSize + coverPageSize,
  )
  const selectedFile =
    allCoverImages.find((file) => file.id === value) ?? null

  return (
    <div className="cover-picker-compact">
      <div className="field-label-row">
        <span className="field-label">封面图片</span>
        <div className="cover-picker-compact__actions">
          <button
            className="text-button text-button--secondary text-button--sm"
            disabled={disabled || filesQuery.isLoading}
            onClick={() => setIsOpen(true)}
            type="button"
          >
            <ImageIcon size={15} strokeWidth={1.8} aria-hidden="true" />
            {selectedFile ? '更换封面' : '从素材库选择'}
          </button>
          {value !== null ? (
            <button
              className="text-button text-button--ghost text-button--sm"
              disabled={disabled}
              onClick={() => onChange(null)}
              type="button"
            >
              <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
              清除
            </button>
          ) : null}
        </div>
      </div>

      {selectedFile ? (
        <div className="cover-picker-card">
          <img
            alt={`${selectedFile.original_name} 封面预览`}
            src={adminFileThumbnailUrl(selectedFile.id)}
          />
          <span>
            <strong>{selectedFile.original_name}</strong>
            <small>
              ID #{selectedFile.id}
              {selectedFile.width && selectedFile.height
                ? ` · ${selectedFile.width} × ${selectedFile.height}`
                : ` · ${selectedFile.mime_type}`}
            </small>
          </span>
        </div>
      ) : (
        <p className="cover-picker__hint">
          {value !== null
            ? `已关联封面文件 #${value}`
            : '未设置封面时，文章列表将使用默认纸面封面。'}
        </p>
      )}

      <AdminModal
        className="admin-modal--wide"
        description={`共 ${filteredImages.length} 张可用公开图片`}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="选择封面图片"
      >
        <div className="cover-picker">
          <label className="admin-search cover-picker__search">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(0)
              }}
              placeholder="搜索图片文件名或类型"
              value={query}
            />
          </label>
          {filesQuery.isError ? (
            <p className="form-error">封面列表暂时无法加载</p>
          ) : null}
          {!filesQuery.isLoading && filteredImages.length === 0 ? (
            <p className="empty-state">
              没有可用于封面的公开图片，请先在素材库上传公开图片。
            </p>
          ) : null}
          <div className="cover-picker__list">
            {visibleFiles.map((file) => (
              <button
                className={
                  file.id === value
                    ? 'cover-picker__item active'
                    : 'cover-picker__item'
                }
                disabled={disabled}
                key={file.id}
                onClick={() => {
                  onChange(file.id)
                  setIsOpen(false)
                }}
                type="button"
              >
                <img
                  alt=""
                  loading="lazy"
                  src={adminFileThumbnailUrl(file.id)}
                  title={`${file.original_name} 缩略图`}
                />
                <span>
                  <strong>{file.original_name}</strong>
                  <small>
                    {file.width && file.height
                      ? `${file.width} × ${file.height}`
                      : file.mime_type}
                  </small>
                </span>
              </button>
            ))}
          </div>
          {filteredImages.length > coverPageSize ? (
            <div className="cover-picker__pager">
              <button
                aria-label="上一页封面"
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
                aria-label="下一页封面"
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
    </div>
  )
}

function isCoverCandidate(file: AdminFileItem): boolean {
  return (
    file.status === 'active' &&
    file.visibility === 'public' &&
    file.mime_type.startsWith('image/')
  )
}
