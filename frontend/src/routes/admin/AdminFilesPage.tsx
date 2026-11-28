import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileArchive, FileImage, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { invalidateFileCaches } from '../../app/queryInvalidation.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { AdminModal } from '../../components/AdminModal.tsx'
import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useAuth } from '../../features/auth/useAuth.ts'
import {
  adminFileThumbnailUrl,
  deleteAdminFile,
  getAdminFileTemporaryUrl,
  listAdminFiles,
  uploadAdminFile,
} from '../../features/files/adminApi.ts'
import { AdminFileUploadPanel } from '../../features/files/AdminFileUploadPanel.tsx'
import { FileDetail } from '../../features/files/FileDetail.tsx'
import { usePagedItems } from '../../hooks/usePagedItems.ts'
import { parseApiTime } from '../../utils/datetime.ts'

import type {
  AdminFileItem,
  AdminFileTemporaryUrlResponse,
  FileVisibility,
} from '../../features/files/types.ts'

const visibilityLabels = {
  public: '公开',
  private: '私有',
} satisfies Record<FileVisibility, string>
const uploadMaxSizeBytes = 20 * 1024 * 1024
const LIST_PAGE_SIZE = 10

type FileFilterType = 'all' | 'image' | 'public' | 'private'

const FILE_FILTERS: Array<{ label: string; value: FileFilterType }> = [
  { label: '全部', value: 'all' },
  { label: '图片', value: 'image' },
  { label: '公开', value: 'public' },
  { label: '私有', value: 'private' },
]

export function AdminFilesPage() {
  const { session } = useAuth()
  const { notify } = useAdminFeedback()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialSelectedId = (() => {
    const raw = searchParams.get('id')
    if (!raw) {
      return null
    }
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  })()

  const [query, setQuery] = useState('')
  const [filterType, setFilterType] = useState<FileFilterType>('all')
  const [selectedId, setSelectedId] = useState<number | null>(initialSelectedId)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [visibility, setVisibility] = useState<FileVisibility>('public')
  const [publicListed, setPublicListed] = useState(false)
  const [altText, setAltText] = useState('')
  const [articleSlug, setArticleSlug] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [listPage, setListPage] = useState(0)
  const [temporaryUrls, setTemporaryUrls] = useState<
    Record<number, AdminFileTemporaryUrlResponse>
  >({})

  const filesQuery = useQuery({
    queryKey: ['admin-files'],
    queryFn: listAdminFiles,
  })
  const allFiles = useMemo(() => filesQuery.data?.items ?? [], [filesQuery.data])

  const files = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return allFiles.filter((file) => {
      if (filterType === 'image' && !file.mime_type.startsWith('image/')) {
        return false
      }
      if (filterType === 'public' && file.visibility !== 'public') {
        return false
      }
      if (filterType === 'private' && file.visibility !== 'private') {
        return false
      }
      if (!keyword) {
        return true
      }
      return (
        file.original_name.toLowerCase().includes(keyword) ||
        file.object_key.toLowerCase().includes(keyword) ||
        file.mime_type.toLowerCase().includes(keyword)
      )
    })
  }, [allFiles, filterType, query])

  const { safePage: safeListPage, visibleItems: visibleFiles } = usePagedItems(
    files,
    listPage,
    LIST_PAGE_SIZE,
  )
  const selectedFile =
    selectedId === null
      ? null
      : allFiles.find((file) => file.id === selectedId) ?? null

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!session) {
        throw new Error('当前会话已失效')
      }
      if (!uploadFile) {
        throw new Error('请选择要上传的文件')
      }
      if (uploadFile.size > uploadMaxSizeBytes) {
        throw new Error('文件超过 20MB，请压缩后再上传')
      }
      return uploadAdminFile(
        uploadFile,
        visibility,
        altText,
        publicListed,
        session.csrfToken,
      )
    },
    onSuccess: (file) => {
      void invalidateFileCaches(queryClient)
      setSelectedId(file.id)
      setUploadFile(null)
      setAltText('')
      setPublicListed(false)
      setNotice('文件已上传')
      notify(`已上传「${file.original_name}」`, 'success')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '上传失败'
      setNotice(message)
      notify(message, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedFile) {
        throw new Error('当前文件无法删除')
      }
      return deleteAdminFile(selectedFile.id, session.csrfToken)
    },
    onSuccess: () => {
      void invalidateFileCaches(queryClient)
      setSelectedId(null)
      setNotice('文件已移入清理队列')
      notify('文件已移入清理队列', 'info')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '删除失败'
      setNotice(message)
      notify(message, 'error')
    },
  })

  const temporaryUrlMutation = useMutation({
    mutationFn: getAdminFileTemporaryUrl,
    onSuccess: (link, fileId) => {
      setTemporaryUrls((current) => ({ ...current, [fileId]: link }))
      setNotice('访问链接已生成')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '访问链接生成失败'
      setNotice(message)
      notify(message, 'error')
    },
  })

  async function getTemporaryUrl(file: AdminFileItem): Promise<string | null> {
    if (file.visibility !== 'public') {
      notify('私有文件仅在后台可见', 'warning')
      return null
    }

    const cached = temporaryUrls[file.id]
    if (cached && parseApiTime(cached.expires_at) > Date.now() + 5000) {
      return cached.url
    }

    const link = await temporaryUrlMutation.mutateAsync(file.id)
    return link.url
  }

  function closeDetailModal() {
    setSelectedId(null)
    if (searchParams.has('id')) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('id')
        return next
      })
    }
  }

  return (
    <div className="admin-flow">
      <section className="admin-heading">
        <span>素材</span>
        <h1>素材库</h1>
      </section>

      <div className="admin-workspace admin-workspace--files">
        <section className="admin-panel admin-panel--list">
          <div className="section-heading">
            <span>素材列表</span>
            <small>
              {filesQuery.isLoading
                ? '加载中'
                : `${files.length} / ${allFiles.length} 件`}
            </small>
          </div>
          {filesQuery.isError ? (
            <p className="form-error">素材列表暂时打不开</p>
          ) : null}
          <label className="admin-search">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => {
                setQuery(event.target.value)
                setListPage(0)
              }}
              placeholder="搜索文件名、MIME 或路径"
              value={query}
            />
          </label>
          <div className="admin-filter-chips" role="tablist" aria-label="筛选素材">
            {FILE_FILTERS.map((option) => (
              <button
                aria-selected={filterType === option.value}
                className={
                  filterType === option.value ? 'admin-chip active' : 'admin-chip'
                }
                key={option.value}
                onClick={() => {
                  setFilterType(option.value)
                  setListPage(0)
                }}
                role="tab"
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="content-list">
            {visibleFiles.map((file) => {
              const isImage = file.mime_type.startsWith('image/')
              return (
                <button
                  className={
                    file.id === selectedFile?.id
                      ? 'content-row content-row--media active'
                      : 'content-row content-row--media'
                  }
                  key={file.id}
                  onClick={() => setSelectedId(file.id)}
                  type="button"
                >
                  {isImage ? (
                    <img
                      alt=""
                      className="content-row__thumb"
                      loading="lazy"
                      src={adminFileThumbnailUrl(file.id)}
                    />
                  ) : (
                    <span className="content-row__icon" aria-hidden="true">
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
                      #{file.id} ·{' '}
                      {file.visibility === 'public'
                        ? file.public_listed
                          ? '公开文件栏'
                          : '文章可引用'
                        : '仅后台可见'}
                    </small>
                  </span>
                  <StatusBadge tone={file.visibility}>
                    {visibilityLabels[file.visibility]}
                  </StatusBadge>
                </button>
              )
            })}
          </div>
          <ListPager
            page={safeListPage}
            pageSize={LIST_PAGE_SIZE}
            totalItems={files.length}
            isLoading={filesQuery.isLoading}
            variant="admin"
            onPageChange={setListPage}
          />
          {!filesQuery.isLoading && files.length === 0 ? (
            <p className="empty-state">没有匹配的素材文件。</p>
          ) : null}
        </section>

        <AdminFileUploadPanel
          altText={altText}
          canSubmit={Boolean(session && uploadFile)}
          isUploading={uploadMutation.isPending}
          onAltTextChange={setAltText}
          onPublicListedChange={setPublicListed}
          onSubmitUpload={() => uploadMutation.mutate()}
          onUploadFileChange={setUploadFile}
          onVisibilityChange={(nextVisibility) => {
            setVisibility(nextVisibility)
            if (nextVisibility === 'private') {
              setPublicListed(false)
            }
          }}
          publicListed={publicListed}
          uploadFile={uploadFile}
          visibility={visibility}
        />
      </div>
      <AdminModal
        className="admin-modal--detail"
        description={notice ?? '点击下方操作可复制引用链接或下载原文件'}
        isOpen={selectedFile !== null}
        onClose={closeDetailModal}
        title="素材详情"
      >
        {selectedFile ? (
          <FileDetail
            articleSlug={articleSlug}
            file={selectedFile}
            getTemporaryUrl={getTemporaryUrl}
            isDeleting={deleteMutation.isPending}
            isLinkLoading={
              temporaryUrlMutation.isPending &&
              temporaryUrlMutation.variables === selectedFile.id
            }
            onArticleSlugChange={setArticleSlug}
            onDelete={() => deleteMutation.mutate()}
            setNotice={setNotice}
            temporaryUrl={temporaryUrls[selectedFile.id] ?? null}
          />
        ) : null}
      </AdminModal>
    </div>
  )
}
