import {
  Blocks,
  BookmarkPlus,
  Copy,
  CornerDownLeft,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'

import { StatusBadge } from '../../components/StatusBadge.tsx'
import {
  EMBED_CHROME_OPTIONS,
  embedBlockToCodeComponentForm,
  validateCodeComponentForm,
} from './codeComponentForm.ts'
import { CodeWorkbench } from './CodeWorkbench.tsx'
import { countEmbedReferences, EMBED_KEY_PATTERN } from './embedTypes.ts'
import { PaperSelect } from './PaperSelectField.tsx'
import { MAX_POST_EMBEDS } from './postForm.ts'

import type { PostCodePayload, PostEmbedBlock } from './types.ts'

export type PostEmbedsLocalTabProps = {
  embeds: PostEmbedBlock[]
  contentMd: string
  disabled: boolean
  allowWrite: boolean
  safeActiveIndex: number
  selectionEpoch: number
  activeOriginKey: string
  isSavingToShared: boolean
  onSelectEmbed: (index: number) => void
  onCreateEmbed: () => void
  onDuplicateEmbed: (index: number) => void
  onDeleteEmbed: (index: number) => void
  onUpdateActiveBlock: (patch: Partial<PostEmbedBlock>) => void
  onKeyInputChange: (nextKey: string) => void
  onInsertPlaceholder: (key: string) => void
  onSyncRename?: () => void
  onSaveActiveToShared: (
    block: PostEmbedBlock,
    validationError: string | null,
    isKeyDuplicate: boolean,
  ) => void
}

export function PostEmbedsLocalTab({
  embeds,
  contentMd,
  disabled,
  allowWrite,
  safeActiveIndex,
  selectionEpoch,
  activeOriginKey,
  isSavingToShared,
  onSelectEmbed,
  onCreateEmbed,
  onDuplicateEmbed,
  onDeleteEmbed,
  onUpdateActiveBlock,
  onKeyInputChange,
  onInsertPlaceholder,
  onSyncRename,
  onSaveActiveToShared,
}: PostEmbedsLocalTabProps) {
  const activeBlock = safeActiveIndex >= 0 ? embeds[safeActiveIndex] : null
  const trimmedActiveKey = activeBlock?.key.trim() ?? ''
  const isKeyPatternValid =
    activeBlock !== null && EMBED_KEY_PATTERN.test(trimmedActiveKey)
  const isKeyDuplicate =
    activeBlock !== null &&
    trimmedActiveKey.length > 0 &&
    embeds.some(
      (item, idx) =>
        idx !== safeActiveIndex && item.key.trim() === trimmedActiveKey,
    )
  const isTitleMissing =
    activeBlock !== null && activeBlock.title.trim().length === 0
  const activeBlockValidationError = activeBlock
    ? validateCodeComponentForm(embedBlockToCodeComponentForm(activeBlock))
    : '未选择组件'
  const canSaveActiveToShared =
    allowWrite &&
    activeBlock !== null &&
    !isKeyDuplicate &&
    activeBlockValidationError === null &&
    !isSavingToShared
  const canSyncRename = Boolean(
    onSyncRename &&
      activeOriginKey &&
      activeOriginKey !== trimmedActiveKey &&
      isKeyPatternValid &&
      !isKeyDuplicate &&
      countEmbedReferences(contentMd, activeOriginKey) > 0,
  )

  function handleCodeChange(nextPayload: PostCodePayload) {
    onUpdateActiveBlock(nextPayload)
  }

  return (
    <div className="embeds-drawer__body">
      <aside
        aria-label="已创建的文章代码组件"
        className="embeds-drawer__sidebar"
      >
        {embeds.length === 0 ? (
          <div className="embeds-drawer__empty-list">
            <p>
              当前文章还没有私有代码组件，可以新建组件或切换到「共享组件库」直接引用。
            </p>
            <button
              className="text-button text-button--secondary text-button--sm"
              disabled={disabled}
              onClick={onCreateEmbed}
              type="button"
            >
              <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
              创建第一个组件
            </button>
          </div>
        ) : (
          <div className="embeds-drawer__list">
            {embeds.map((block, index) => {
              const keyTrimmed = block.key.trim()
              const refCount = countEmbedReferences(contentMd, keyTrimmed)
              const isActive = index === safeActiveIndex
              const canInsert = EMBED_KEY_PATTERN.test(keyTrimmed)
              return (
                <div
                  className={
                    isActive
                      ? 'embeds-drawer__item active'
                      : 'embeds-drawer__item'
                  }
                  key={index}
                >
                  <button
                    className="embeds-drawer__item-select"
                    onClick={() => onSelectEmbed(index)}
                    type="button"
                  >
                    <div className="embeds-drawer__item-head">
                      <strong>{block.title.trim() || '未命名组件'}</strong>
                      <StatusBadge
                        tone={refCount > 0 ? 'published' : 'neutral'}
                      >
                        {refCount > 0 ? '已引用' : '未引用'}
                      </StatusBadge>
                    </div>
                    <code>::embed[{keyTrimmed || '...'}]</code>
                  </button>

                  <div className="embeds-drawer__item-actions">
                    <button
                      className="text-button text-button--ghost text-button--sm"
                      disabled={disabled || !canInsert}
                      onClick={() => onInsertPlaceholder(keyTrimmed)}
                      title="将组件占位符插入正文光标处"
                      type="button"
                    >
                      <CornerDownLeft
                        size={13}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      插入正文
                    </button>
                    <button
                      aria-label={`复制组件 ${block.title || keyTrimmed}`}
                      className="icon-button embeds-drawer__mini-btn"
                      disabled={disabled || embeds.length >= MAX_POST_EMBEDS}
                      onClick={() => onDuplicateEmbed(index)}
                      title="复制组件"
                      type="button"
                    >
                      <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      aria-label={`删除组件 ${block.title || keyTrimmed}`}
                      className="icon-button embeds-drawer__mini-btn embeds-drawer__mini-btn--danger"
                      disabled={disabled}
                      onClick={() => onDeleteEmbed(index)}
                      title="删除组件"
                      type="button"
                    >
                      <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </aside>

      <main className="embeds-drawer__main">
        {activeBlock ? (
          <>
            <div className="embeds-drawer__meta">
              <label className="embeds-drawer__field">
                <span>组件标题</span>
                <input
                  className={isTitleMissing ? 'is-invalid' : undefined}
                  disabled={disabled}
                  maxLength={120}
                  onChange={(event) =>
                    onUpdateActiveBlock({ title: event.target.value })
                  }
                  placeholder="例如：交互式图表演示"
                  value={activeBlock.title}
                />
                {isTitleMissing ? (
                  <small className="code-workbench__field-error">
                    组件标题不能为空
                  </small>
                ) : null}
              </label>

              <label className="embeds-drawer__field">
                <span>组件标识（key）</span>
                <input
                  className={
                    !isKeyPatternValid || isKeyDuplicate
                      ? 'embeds-drawer__key-input is-invalid'
                      : 'embeds-drawer__key-input'
                  }
                  disabled={disabled}
                  maxLength={48}
                  onChange={(event) => onKeyInputChange(event.target.value)}
                  placeholder="demo-1"
                  value={activeBlock.key}
                />
                {!isKeyPatternValid ? (
                  <small className="code-workbench__field-error">
                    须以小写字母或数字开头，仅支持 a-z、0-9、-、_（最多 48 位）
                  </small>
                ) : isKeyDuplicate ? (
                  <small className="code-workbench__field-error">
                    标识与当前文章内其他组件重复
                  </small>
                ) : null}
              </label>

              <div className="embeds-drawer__field">
                <span>展示外观</span>
                <PaperSelect
                  ariaLabel="展示外观"
                  compact
                  disabled={disabled}
                  onChange={(nextChrome) =>
                    onUpdateActiveBlock({ chrome: nextChrome })
                  }
                  options={EMBED_CHROME_OPTIONS}
                  value={activeBlock.chrome}
                />
              </div>

              <div className="embeds-drawer__meta-action">
                <button
                  className="text-button text-button--secondary text-button--sm"
                  disabled={disabled || !isKeyPatternValid || isKeyDuplicate}
                  onClick={() => onInsertPlaceholder(trimmedActiveKey)}
                  type="button"
                >
                  <CornerDownLeft
                    size={14}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  插入到正文
                </button>
                {allowWrite ? (
                  <button
                    className="text-button text-button--ghost text-button--sm"
                    disabled={!canSaveActiveToShared}
                    onClick={() =>
                      onSaveActiveToShared(
                        activeBlock,
                        activeBlockValidationError,
                        isKeyDuplicate,
                      )
                    }
                    title={
                      isKeyDuplicate
                        ? '组件标识与本文其他组件重复'
                        : (activeBlockValidationError ??
                          '将当前组件保存到全局共享组件库，供其他文章复用')
                    }
                    type="button"
                  >
                    <BookmarkPlus
                      size={14}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    {isSavingToShared ? '存入中' : '存入共享库'}
                  </button>
                ) : null}
              </div>
            </div>

            {canSyncRename && onSyncRename ? (
              <div className="embeds-drawer__rename-bar">
                <span>
                  检测到正文仍引用 <code>::embed[{activeOriginKey}]</code>
                </span>
                <button
                  className="text-button text-button--secondary text-button--sm"
                  disabled={disabled}
                  onClick={onSyncRename}
                  type="button"
                >
                  <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
                  同步更新正文占位符
                </button>
              </div>
            ) : null}

            <CodeWorkbench
              disabled={disabled}
              key={selectionEpoch}
              mode="embed"
              onChange={handleCodeChange}
              value={activeBlock}
            />
          </>
        ) : (
          <div className="embeds-drawer__empty-stage">
            <Blocks size={28} strokeWidth={1.5} aria-hidden="true" />
            <h3>尚未选择本文组件</h3>
            <p>
              点击右上角「新建本文组件」可创建专属于当前文章的交互模块，也可切换到左侧「共享组件库」直接引用跨文章复用组件。
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
