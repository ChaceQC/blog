import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Download,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  FileVideo,
  Loader2,
} from 'lucide-react'
import { type CSSProperties, useState } from 'react'

import { publicErrorMessage } from '../../api/client.ts'
import { ListPager } from '../../components/ListPager.tsx'
import { PublicNotice } from '../../components/PublicNotice.tsx'
import { PublicSkeletonList } from '../../components/PublicSkeleton.tsx'
import { useScrollReveal } from '../../hooks/useMotion.ts'
import {
  getPublicFileTemporaryUrl,
  listPublicFiles,
} from '../../features/files/api.ts'
import type { PublicFileItem } from '../../features/files/types.ts'
import { usePageSeo } from '../../features/seo/usePageSeo.ts'
import { useQueryPage } from '../../hooks/useQueryPage.ts'
import { formatChinaDateTime } from '../../utils/datetime.ts'

const PAGE_SIZE = 12
const pageDescription = '整理公开分享的文档与附件，点击即可获取临时下载链接。'
const emptyFiles: PublicFileItem[] = []

export function FilesPage() {
  const { page, setPage } = useQueryPage()
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'info' | 'success' | 'error'
    message: string
  } | null>(null)
  const filesQuery = useQuery({
    queryKey: ['public-files', page],
    queryFn: ({ signal }) =>
      listPublicFiles({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, signal }),
  })
  const temporaryUrlMutation = useMutation({
    mutationFn: (fileId: number) => getPublicFileTemporaryUrl(fileId),
  })
  const files = filesQuery.data?.items ?? emptyFiles
  const totalFiles = filesQuery.data?.total ?? 0
  const revealRef = useScrollReveal<HTMLDivElement>([files.length, page])
  const filesErrorMessage = publicErrorMessage(
    filesQuery.error,
    '文件列表暂时不可用。',
  )
  usePageSeo({
    title: '文件',
    description: pageDescription,
    path: '/files',
    keywords: '公开文件,附件,资料',
  })

  async function openFile(file: PublicFileItem) {
    if (downloadingId !== null) {
      return
    }
    setDownloadingId(file.id)
    setNotice(null)
    try {
      const link = await temporaryUrlMutation.mutateAsync(file.id)
      window.open(link.url, '_blank', 'noopener,noreferrer')
      setNotice({
        tone: 'success',
        message: `已为「${file.original_name}」生成下载链接，有效至 ${formatChinaDateTime(link.expires_at, '未知时间')}。`,
      })
    } catch (error) {
      setNotice({
        tone: 'error',
        message: publicErrorMessage(error, '下载链接暂时无法生成。'),
      })
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div className="page-flow page-flow--narrow">
      <section className="page-heading page-heading--compact">
        <small>FILES</small>
        <h1>文件</h1>
        <p>{pageDescription}</p>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <div className="section-heading--stacked">
            <small>ATTACHMENTS</small>
            <span>公开文件</span>
          </div>
          <small className="section-heading__meta">
            {filesQuery.isLoading
              ? '加载中…'
              : `共 ${totalFiles} 份 · 第 ${page + 1} 页`}
          </small>
        </div>
        {notice ? (
          <PublicNotice
            message={notice.message}
            onDismiss={() => setNotice(null)}
            tone={notice.tone}
          />
        ) : null}
        {filesQuery.isError ? (
          <PublicNotice tone="error" message={filesErrorMessage} />
        ) : null}
        {filesQuery.isLoading ? (
          <PublicSkeletonList count={4} variant="row" />
        ) : null}
        {!filesQuery.isLoading && !filesQuery.isError && totalFiles === 0 ? (
          <p className="empty-state">还没有公开文件。</p>
        ) : null}
        <div className="compact-list" ref={revealRef}>
          {files.map((file, index) => {
            const { icon: FileIcon, label } = resolveFilePresentation(file)
            const isRowPending = downloadingId === file.id

            return (
              <button
                className="compact-row file-download-row reveal-target"
                data-reveal
                disabled={downloadingId !== null}
                key={file.id}
                onClick={() => void openFile(file)}
                style={{ '--reveal-delay': `${Math.min(index * 40, 200)}ms` } as CSSProperties}
                type="button"
              >
                <span className="file-download-row__icon" aria-hidden="true">
                  <FileIcon size={18} strokeWidth={1.7} />
                </span>
                <span className="file-download-row__body">
                  <strong>{file.original_name}</strong>
                  <small>
                    {label} · {formatFileSize(file.size_bytes)}
                  </small>
                </span>
                <span className="compact-row__meta">
                  <small>{isRowPending ? '生成中…' : '下载'}</small>
                  {isRowPending ? (
                    <Loader2
                      className="icon-spin"
                      size={16}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <Download size={16} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </span>
              </button>
            )
          })}
        </div>
        <ListPager
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={totalFiles}
          isLoading={filesQuery.isLoading}
          onPageChange={setPage}
        />
      </section>
    </div>
  )
}

function resolveFilePresentation(file: PublicFileItem) {
  const mime = file.mime_type.toLowerCase()
  const ext = file.extension.replace(/^\./, '').toLowerCase()

  if (mime.startsWith('image/')) {
    return { icon: FileImage, label: ext ? `${ext.toUpperCase()} 图片` : '图片' }
  }
  if (mime.startsWith('video/')) {
    return { icon: FileVideo, label: ext ? `${ext.toUpperCase()} 视频` : '视频' }
  }
  if (mime.startsWith('audio/')) {
    return { icon: FileAudio, label: ext ? `${ext.toUpperCase()} 音频` : '音频' }
  }
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    ['zip', 'tar', 'gz', 'tgz', 'rar', '7z'].includes(ext)
  ) {
    return { icon: FileArchive, label: ext ? `${ext.toUpperCase()} 压缩包` : '压缩包' }
  }
  if (
    mime === 'application/pdf' ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.startsWith('text/plain') ||
    mime.startsWith('text/markdown') ||
    ['pdf', 'doc', 'docx', 'md', 'txt'].includes(ext)
  ) {
    return { icon: FileText, label: ext ? `${ext.toUpperCase()} 文档` : '文档' }
  }
  if (
    mime.includes('json') ||
    mime.includes('javascript') ||
    mime.includes('xml') ||
    ['json', 'ts', 'tsx', 'js', 'py', 'go', 'rs', 'yaml', 'yml', 'toml'].includes(ext)
  ) {
    return { icon: FileCode, label: ext ? `${ext.toUpperCase()} 代码` : '代码' }
  }
  return { icon: File, label: ext ? `${ext.toUpperCase()} 文件` : '附件' }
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
