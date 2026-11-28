import { FileUp, UploadCloud, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react'

import type { FileVisibility } from './types.ts'

type AdminFileUploadPanelProps = {
  uploadFile: File | null
  visibility: FileVisibility
  publicListed: boolean
  altText: string
  canSubmit: boolean
  isUploading: boolean
  onUploadFileChange: (file: File | null) => void
  onVisibilityChange: (visibility: FileVisibility) => void
  onPublicListedChange: (publicListed: boolean) => void
  onAltTextChange: (altText: string) => void
  onSubmitUpload: () => void
}

export function AdminFileUploadPanel({
  uploadFile,
  visibility,
  publicListed,
  altText,
  canSubmit,
  isUploading,
  onUploadFileChange,
  onVisibilityChange,
  onPublicListedChange,
  onAltTextChange,
  onSubmitUpload,
}: AdminFileUploadPanelProps) {
  const [isDragging, setIsDragging] = useState(false)

  const previewUrl = useMemo(() => {
    if (!uploadFile || !uploadFile.type.startsWith('image/')) {
      return null
    }
    return URL.createObjectURL(uploadFile)
  }, [uploadFile])

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    if (!isDragging) {
      setIsDragging(true)
    }
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setIsDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setIsDragging(false)
    const droppedFile = event.dataTransfer.files?.[0] ?? null
    if (droppedFile) {
      onUploadFileChange(droppedFile)
    }
  }

  return (
    <section className="admin-panel admin-panel--editor">
      <div className="section-heading">
        <span>上传素材</span>
        <small>支持图片与 PDF，单文件不超过 20MB</small>
      </div>
      <form
        className="content-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (canSubmit && !isUploading) {
            onSubmitUpload()
          }
        }}
      >
        <div className="field-group">
          <div className="field-label-row">
            <span className="field-label">选择或拖拽文件</span>
            {uploadFile ? (
              <button
                className="text-button text-button--ghost text-button--sm"
                onClick={() => onUploadFileChange(null)}
                type="button"
              >
                <X size={14} strokeWidth={1.8} aria-hidden="true" />
                清空已选
              </button>
            ) : null}
          </div>
          <label
            className={
              isDragging
                ? 'file-picker file-picker--dropzone file-picker--dragging'
                : 'file-picker file-picker--dropzone'
            }
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
          >
            <input
              accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
              className="file-picker__input"
              onChange={(event) => handleFileChange(event, onUploadFileChange)}
              type="file"
            />
            {previewUrl ? (
              <img
                alt="待上传图片预览"
                className="file-picker__preview"
                src={previewUrl}
              />
            ) : (
              <span className="file-picker__action" aria-hidden="true">
                <FileUp size={17} strokeWidth={1.8} />
                {uploadFile ? '重新选择' : '选择文件'}
              </span>
            )}
            <span className="file-picker__summary">
              <strong>
                {uploadFile?.name ?? '点击选择，或将文件拖放到此处'}
              </strong>
              <small>
                {uploadFile
                  ? `${formatFileSize(uploadFile.size)} · ${
                      uploadFile.type || '未知类型'
                    }`
                  : 'JPEG、PNG、GIF、WebP 或 PDF，最大 20MB'}
              </small>
            </span>
          </label>
        </div>

        <div className="form-grid form-grid--two">
          <label>
            可见性
            <select
              onChange={(event) =>
                onVisibilityChange(event.target.value as FileVisibility)
              }
              value={visibility}
            >
              <option value="public">公开</option>
              <option value="private">私有</option>
            </select>
          </label>
          <label className="checkbox-field">
            <input
              checked={publicListed}
              disabled={visibility !== 'public'}
              onChange={(event) => onPublicListedChange(event.target.checked)}
              type="checkbox"
            />
            展示在公开文件栏
          </label>
        </div>

        <label>
          替代文本（Alt）
          <input
            onChange={(event) => onAltTextChange(event.target.value)}
            placeholder="用于图片说明与无障碍描述（可选）"
            value={altText}
          />
        </label>

        <div className="form-actions">
          <button
            className="text-button"
            disabled={!canSubmit || isUploading}
            title={!uploadFile ? '请先选择要上传的文件' : undefined}
            type="submit"
          >
            <UploadCloud size={17} strokeWidth={1.8} aria-hidden="true" />
            {isUploading ? '上传中…' : '上传文件'}
          </button>
        </div>
      </form>

      <div className="admin-note-list">
        <p>公开图片可在文章编辑器中通过「插入素材图片」直接引用。</p>
        <p>勾选「展示在公开文件栏」后，访客可在前台文件页下载。</p>
        <p>删除后的文件会先移出列表，随后由后台任务清理原文件。</p>
      </div>
    </section>
  )
}

function handleFileChange(
  event: ChangeEvent<HTMLInputElement>,
  setUploadFile: (file: File | null) => void,
) {
  setUploadFile(event.target.files?.[0] ?? null)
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
