import {
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileImage,
  ImagePlus,
  Trash2,
} from 'lucide-react'

import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { formatChinaDateTime } from '../../utils/datetime.ts'
import { adminFileDownloadUrl, adminFileThumbnailUrl } from './adminApi.ts'

import type { AdminFileItem, AdminFileTemporaryUrlResponse } from './types.ts'

type FileDetailProps = {
  articleSlug: string
  file: AdminFileItem
  getTemporaryUrl: (file: AdminFileItem) => Promise<string | null>
  isDeleting: boolean
  isLinkLoading: boolean
  onArticleSlugChange: (slug: string) => void
  onDelete: () => void
  setNotice: (notice: string | null) => void
  temporaryUrl: AdminFileTemporaryUrlResponse | null
}

export function FileDetail({
  articleSlug,
  file,
  getTemporaryUrl,
  isDeleting,
  isLinkLoading,
  onArticleSlugChange,
  onDelete,
  setNotice,
  temporaryUrl,
}: FileDetailProps) {
  const { confirm, notify } = useAdminFeedback()
  const isPublic = file.visibility === 'public'
  const isImage = file.mime_type.startsWith('image/')
  const isArticleImage = isPublic && isImage

  function emitNotice(message: string, tone: 'success' | 'error' | 'info' = 'info') {
    setNotice(message)
    notify(message, tone)
  }

  async function handleConfirmDelete() {
    const usageWarning =
      file.usage_count > 0
        ? `该素材当前被引用了 ${file.usage_count} 次，删除后关联位置的图片或链接将失效。`
        : '删除后文件会从素材列表移出并进入清理队列。'
    const ok = await confirm({
      title: `删除素材「${file.original_name}」？`,
      description: usageWarning,
      confirmLabel: '确认删除',
      cancelLabel: '取消',
      tone: 'danger',
    })
    if (ok) {
      onDelete()
    }
  }

  return (
    <div className="admin-detail">
      <div className="file-inspector">
        {isImage ? (
          <img
            alt={file.alt_text || file.original_name}
            className="file-inspector__thumb"
            src={adminFileThumbnailUrl(file.id)}
          />
        ) : (
          <span className="file-inspector__icon" aria-hidden="true">
            {file.mime_type.includes('pdf') ? (
              <FileArchive size={22} strokeWidth={1.7} />
            ) : (
              <FileImage size={22} strokeWidth={1.7} />
            )}
          </span>
        )}
        <span>
          <strong>{file.original_name}</strong>
          <small>
            {file.mime_type} · {formatFileSize(file.size_bytes)}
          </small>
        </span>
      </div>
      <dl className="detail-list">
        <div>
          <dt>文件 ID</dt>
          <dd>{file.id}</dd>
        </div>
        <div>
          <dt>存储路径</dt>
          <dd>{file.object_key}</dd>
        </div>
        <div>
          <dt>{isPublic ? '访问链接' : '访问范围'}</dt>
          <dd>
            {isPublic && temporaryUrl ? (
              <a href={temporaryUrl.url} target="_blank" rel="noreferrer">
                {temporaryUrl.url}
              </a>
            ) : isPublic ? (
              '按需生成，短时间内有效'
            ) : (
              '仅后台可见'
            )}
          </dd>
        </div>
        <div>
          <dt>公开文件栏</dt>
          <dd>{file.public_listed ? '展示' : '不展示'}</dd>
        </div>
        <div>
          <dt>尺寸</dt>
          <dd>
            {file.width && file.height
              ? `${file.width} × ${file.height}`
              : '未记录'}
          </dd>
        </div>
        <div>
          <dt>引用数</dt>
          <dd>{file.usage_count}</dd>
        </div>
        <div>
          <dt>更新时间</dt>
          <dd>{formatChinaDateTime(file.updated_at, '未记录')}</dd>
        </div>
        {temporaryUrl ? (
          <div>
            <dt>链接有效期</dt>
            <dd>{formatChinaDateTime(temporaryUrl.expires_at, '未记录')}</dd>
          </div>
        ) : null}
      </dl>
      {isArticleImage ? (
        <label className="inline-field">
          文章 Slug（用于生成文章 Markdown 引用）
          <input
            onChange={(event) => onArticleSlugChange(event.target.value)}
            placeholder="填写要引用这张图的文章 slug"
            value={articleSlug}
          />
        </label>
      ) : null}
      <div className="form-actions form-actions--split">
        <div className="form-actions__group">
          {isArticleImage ? (
            <button
              className="text-button"
              disabled={!articleSlug.trim()}
              onClick={() => void copyArticleImageLink(file, articleSlug, emitNotice)}
              title={!articleSlug.trim() ? '请先填写文章 Slug' : undefined}
              type="button"
            >
              <ImagePlus size={16} strokeWidth={1.8} aria-hidden="true" />
              复制文章引用
            </button>
          ) : null}
          <button
            className="text-button text-button--secondary"
            disabled={!isPublic || isLinkLoading}
            onClick={() => void copyFileLink(file, getTemporaryUrl, emitNotice)}
            type="button"
          >
            <Copy size={16} strokeWidth={1.8} aria-hidden="true" />
            {isLinkLoading ? '生成中' : '复制临时链接'}
          </button>
          <button
            className="text-button text-button--secondary"
            onClick={() => void copyFileId(file, emitNotice)}
            type="button"
          >
            <Copy size={16} strokeWidth={1.8} aria-hidden="true" />
            复制 ID
          </button>
          {isPublic ? (
            <button
              className="text-button text-button--ghost"
              disabled={isLinkLoading}
              onClick={() => void openFileLink(file, getTemporaryUrl, emitNotice)}
              type="button"
            >
              <ExternalLink size={16} strokeWidth={1.8} aria-hidden="true" />
              打开
            </button>
          ) : null}
          <button
            className="text-button text-button--ghost"
            onClick={() => openAdminDownload(file, emitNotice)}
            type="button"
          >
            <Download size={16} strokeWidth={1.8} aria-hidden="true" />
            下载
          </button>
        </div>

        <button
          className="text-button text-button--danger"
          disabled={isDeleting}
          onClick={() => void handleConfirmDelete()}
          type="button"
        >
          <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
          {isDeleting ? '删除中' : '删除'}
        </button>
      </div>
    </div>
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

function openAdminDownload(
  file: AdminFileItem,
  emitNotice: (message: string, tone?: 'success' | 'error' | 'info') => void,
) {
  const opened = window.open(
    adminFileDownloadUrl(file.id),
    '_blank',
    'noopener,noreferrer',
  )
  if (!opened) {
    emitNotice('浏览器拦截了下载窗口，请允许弹出后重试', 'error')
  }
}

async function copyFileId(
  file: AdminFileItem,
  emitNotice: (message: string, tone?: 'success' | 'error' | 'info') => void,
) {
  navigator.clipboard
    .writeText(String(file.id))
    .then(() => emitNotice('文件 ID 已复制', 'success'))
    .catch(() => emitNotice('复制失败，请手动选择 ID', 'error'))
}

async function copyFileLink(
  file: AdminFileItem,
  getTemporaryUrl: (file: AdminFileItem) => Promise<string | null>,
  emitNotice: (message: string, tone?: 'success' | 'error' | 'info') => void,
) {
  let publicFileUrl: string | null
  try {
    publicFileUrl = await getTemporaryUrl(file)
  } catch {
    return
  }
  if (!publicFileUrl) {
    return
  }
  navigator.clipboard
    .writeText(publicFileUrl)
    .then(() => emitNotice('访问链接已复制', 'success'))
    .catch(() => emitNotice('复制失败，请手动选择链接', 'error'))
}

async function openFileLink(
  file: AdminFileItem,
  getTemporaryUrl: (file: AdminFileItem) => Promise<string | null>,
  emitNotice: (message: string, tone?: 'success' | 'error' | 'info') => void,
) {
  let publicFileUrl: string | null
  try {
    publicFileUrl = await getTemporaryUrl(file)
  } catch {
    return
  }
  if (!publicFileUrl) {
    return
  }

  const opened = window.open(publicFileUrl, '_blank', 'noopener,noreferrer')
  if (!opened) {
    emitNotice('浏览器拦截了新窗口，请复制链接后打开', 'error')
  }
}

async function copyArticleImageLink(
  file: AdminFileItem,
  postSlug: string,
  emitNotice: (message: string, tone?: 'success' | 'error' | 'info') => void,
) {
  const slug = postSlug.trim()
  if (!slug) {
    emitNotice('先填写文章 Slug', 'error')
    return
  }
  if (file.visibility !== 'public' || !file.mime_type.startsWith('image/')) {
    emitNotice('只有公开图片能作为文章图片引用', 'error')
    return
  }

  const altText = file.alt_text?.trim() || file.original_name
  const markdown = `![${altText}](/api/public/posts/${slug}/files/${file.id}/render)`
  navigator.clipboard
    .writeText(markdown)
    .then(() => emitNotice('文章引用已复制', 'success'))
    .catch(() => emitNotice('复制失败，请手动选择引用', 'error'))
}
