import { Check, Copy } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import {
  CODE_COMPONENT_CATEGORY_SUGGESTIONS,
  EMBED_CHROME_OPTIONS,
  MAX_CODE_COMPONENT_CATEGORY_LENGTH,
  MAX_CODE_COMPONENT_DESCRIPTION_LENGTH,
  MAX_CODE_COMPONENT_TITLE_LENGTH,
} from './codeComponentForm.ts'
import { PaperCombobox, PaperSelect } from './PaperSelectField.tsx'

import type { CodeComponentFormPayload } from './types.ts'

export type CodeComponentMetaFormProps = {
  form: CodeComponentFormPayload
  categories: string[]
  disabled: boolean
  isTitleMissing: boolean
  isKeyPatternValid: boolean
  isKeyDuplicate: boolean
  onUpdateField: <Key extends keyof CodeComponentFormPayload>(
    key: Key,
    value: CodeComponentFormPayload[Key],
  ) => void
}

export function CodeComponentMetaForm({
  form,
  categories,
  disabled,
  isTitleMissing,
  isKeyPatternValid,
  isKeyDuplicate,
  onUpdateField,
}: CodeComponentMetaFormProps) {
  const { notify } = useAdminFeedback()
  const categoryInputId = useId()
  const copyTimerRef = useRef<number>(0)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const categorySuggestions = useMemo(() => {
    const merged = new Set<string>([...CODE_COMPONENT_CATEGORY_SUGGESTIONS])
    for (const item of categories) {
      merged.add(item)
    }
    return Array.from(merged)
  }, [categories])

  const trimmedKey = form.key.trim()
  const placeholderText = `::embed[${trimmedKey || '...'}]`
  const canCopyPlaceholder = isKeyPatternValid && trimmedKey.length > 0
  const isCopied = copiedKey === trimmedKey && canCopyPlaceholder

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), [])

  async function handleCopyPlaceholder() {
    if (!canCopyPlaceholder) {
      return
    }
    try {
      await navigator.clipboard.writeText(placeholderText)
      setCopiedKey(trimmedKey)
      notify(`已复制占位符 ${placeholderText}`, 'success')
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      notify('复制失败，请手动选中占位符复制', 'error')
    }
  }

  return (
    <div className="code-component-meta">
      <div className="form-grid form-grid--two">
        <label className="code-component-meta__field">
          <span>组件标题</span>
          <input
            className={isTitleMissing ? 'is-invalid' : undefined}
            disabled={disabled}
            maxLength={MAX_CODE_COMPONENT_TITLE_LENGTH}
            onChange={(event) => onUpdateField('title', event.target.value)}
            placeholder="例如：交互式坐标图卡片"
            required
            value={form.title}
          />
          {isTitleMissing ? (
            <small className="code-workbench__field-error">
              组件标题不能为空
            </small>
          ) : null}
        </label>

        <label className="code-component-meta__field">
          <span>组件标识（key）</span>
          <input
            className={
              !isKeyPatternValid || isKeyDuplicate
                ? 'embeds-drawer__key-input is-invalid'
                : 'embeds-drawer__key-input'
            }
            disabled={disabled}
            maxLength={48}
            onChange={(event) => onUpdateField('key', event.target.value)}
            placeholder="shared-1"
            required
            value={form.key}
          />
          <div className="code-component-meta__key-helper">
            <code>{placeholderText}</code>
            <button
              className="text-button text-button--ghost text-button--sm"
              disabled={!canCopyPlaceholder}
              onClick={() => void handleCopyPlaceholder()}
              type="button"
            >
              {isCopied ? (
                <>
                  <Check size={13} strokeWidth={2} aria-hidden="true" />
                  已复制
                </>
              ) : (
                <>
                  <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
                  复制占位符
                </>
              )}
            </button>
          </div>
          {!isKeyPatternValid ? (
            <small className="code-workbench__field-error">
              须以小写字母或数字开头，仅支持 a-z、0-9、-、_（最多 48 位）
            </small>
          ) : isKeyDuplicate ? (
            <small className="code-workbench__field-error">
              该标识已被其他共享组件使用
            </small>
          ) : null}
        </label>
      </div>

      <div className="form-grid form-grid--two">
        <div className="code-component-meta__field">
          <label htmlFor={categoryInputId}>分类（可选）</label>
          <PaperCombobox
            ariaLabel="推荐分类"
            disabled={disabled}
            id={categoryInputId}
            maxLength={MAX_CODE_COMPONENT_CATEGORY_LENGTH}
            onChange={(nextValue) => onUpdateField('category', nextValue)}
            placeholder="例如：动画、图表、工具、排版"
            suggestions={categorySuggestions}
            value={form.category ?? ''}
          />
        </div>

        <div className="code-component-meta__field">
          <span>展示外观</span>
          <PaperSelect
            ariaLabel="展示外观"
            disabled={disabled}
            onChange={(nextValue) => onUpdateField('chrome', nextValue)}
            options={EMBED_CHROME_OPTIONS}
            value={form.chrome}
          />
        </div>
      </div>

      <label className="code-component-meta__field">
        <span>简短说明（可选）</span>
        <input
          disabled={disabled}
          maxLength={MAX_CODE_COMPONENT_DESCRIPTION_LENGTH}
          onChange={(event) => onUpdateField('description', event.target.value)}
          placeholder="说明组件用途、交互方式或适用文章场景，方便日后检索复用"
          value={form.description ?? ''}
        />
      </label>
    </div>
  )
}
