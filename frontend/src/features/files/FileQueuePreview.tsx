import { useQuery } from '@tanstack/react-query'
import { FileArchive, FileImage, UploadCloud } from 'lucide-react'
import { Link } from 'react-router-dom'

import { adminFileThumbnailUrl, listAdminFiles } from './adminApi.ts'

export function FileQueuePreview() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ['admin-files'],
    queryFn: listAdminFiles,
  })
  const files = data?.items ?? []

  return (
    <section className="admin-panel">
      <div className="section-heading">
        <span>最近素材</span>
        <Link className="admin-section-link" to="/admin/files">
          <UploadCloud size={15} strokeWidth={1.8} aria-hidden="true" />
          进入素材库
        </Link>
      </div>
      <div className="file-list">
        {files.slice(0, 5).map((file) => {
          const isImage = file.mime_type.startsWith('image/')
          return (
            <Link
              className="file-row file-row--link"
              key={file.id}
              to={`/admin/files?id=${file.id}`}
            >
              {isImage ? (
                <img
                  alt=""
                  className="file-row__thumb"
                  loading="lazy"
                  src={adminFileThumbnailUrl(file.id)}
                />
              ) : (
                <span className="file-row__icon" aria-hidden="true">
                  {file.mime_type.includes('pdf') ? (
                    <FileArchive size={17} strokeWidth={1.8} />
                  ) : (
                    <FileImage size={17} strokeWidth={1.8} />
                  )}
                </span>
              )}
              <span>
                <strong>{file.original_name}</strong>
                <small>
                  {formatFileSize(file.size_bytes)} ·{' '}
                  {file.visibility === 'public' ? '公开' : '私有'}
                </small>
              </span>
            </Link>
          )
        })}
        {isError ? <p className="form-error">素材列表暂时打不开</p> : null}
        {!isLoading && !isError && files.length === 0 ? (
          <p className="empty-state">还没有上传素材。</p>
        ) : null}
      </div>
    </section>
  )
}

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`
  }
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`
  }
  return `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`
}
