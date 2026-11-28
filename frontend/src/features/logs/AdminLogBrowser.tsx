import { RefreshCw, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ListPager } from '../../components/ListPager.tsx'
import { StatusBadge, type StatusTone } from '../../components/StatusBadge.tsx'
import { formatChinaDateTime } from '../../utils/datetime.ts'

import type {
  AccessLogItem,
  AuditLogItem,
  LoginLogItem,
  SecurityEventItem,
} from './types.ts'

export type LogTab = 'audit' | 'access' | 'login' | 'security'
export type LogRecord =
  | { tab: 'audit'; item: AuditLogItem }
  | { tab: 'access'; item: AccessLogItem }
  | { tab: 'login'; item: LoginLogItem }
  | { tab: 'security'; item: SecurityEventItem }

const logTabLabels = {
  audit: '操作',
  access: '访问',
  login: '登录',
  security: '事件',
} satisfies Record<LogTab, string>

type AdminLogBrowserProps = {
  activeTab: LogTab
  records: LogRecord[]
  selectedKey: string | null
  page: number
  pageSize: number
  totalItems: number
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  onPageChange: (page: number) => void
  onRefresh: () => void
  onSelectKey: (key: string | null) => void
  onSwitchTab: (tab: LogTab) => void
}

export function AdminLogBrowser({
  activeTab,
  records,
  selectedKey,
  page,
  pageSize,
  totalItems,
  isLoading,
  isFetching,
  isError,
  onPageChange,
  onRefresh,
  onSelectKey,
  onSwitchTab,
}: AdminLogBrowserProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [onlyAlert, setOnlyAlert] = useState(false)

  const filteredRecords = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return records.filter((record) => {
      if (onlyAlert && !isAlertRecord(record)) {
        return false
      }
      if (!keyword) {
        return true
      }
      return recordSearchText(record).includes(keyword)
    })
  }, [onlyAlert, records, searchQuery])

  const selectedRecord =
    filteredRecords.find((record) => logKey(record) === selectedKey) ??
    filteredRecords[0] ??
    null

  const showAlertToggle =
    activeTab === 'access' || activeTab === 'login' || activeTab === 'security'

  return (
    <section className="admin-panel">
      <div className="log-toolbar">
        <div className="admin-tabs" role="tablist" aria-label="日志类型">
          {(Object.keys(logTabLabels) as LogTab[]).map((tab) => (
            <button
              aria-selected={activeTab === tab}
              className={activeTab === tab ? 'admin-tab active' : 'admin-tab'}
              key={tab}
              onClick={() => {
                setSearchQuery('')
                setOnlyAlert(false)
                onSwitchTab(tab)
              }}
              role="tab"
              type="button"
            >
              {logTabLabels[tab]}
            </button>
          ))}
        </div>

        <div className="log-toolbar__controls">
          <label className="admin-search admin-search--compact">
            <Search size={15} strokeWidth={1.8} aria-hidden="true" />
            <input
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="筛选本页记录（路径、动作、IP）"
              value={searchQuery}
            />
          </label>
          {showAlertToggle ? (
            <button
              aria-pressed={onlyAlert}
              className={onlyAlert ? 'admin-chip active' : 'admin-chip'}
              onClick={() => setOnlyAlert((current) => !current)}
              type="button"
            >
              仅看异常
            </button>
          ) : null}
          <button
            className="text-button text-button--secondary text-button--sm"
            disabled={isFetching}
            onClick={onRefresh}
            type="button"
          >
            <RefreshCw
              className={isFetching ? 'icon-spin' : undefined}
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            刷新
          </button>
        </div>
      </div>

      {isError ? (
        <p className="form-error">{logTabLabels[activeTab]}日志暂时打不开</p>
      ) : null}

      <div className="log-browser">
        <div className="log-list" role="tabpanel">
          {filteredRecords.map((record) => {
            const badge = logBadge(record)
            return (
              <button
                className={
                  logKey(record) === logKey(selectedRecord)
                    ? 'content-row active'
                    : 'content-row'
                }
                key={logKey(record)}
                onClick={() => onSelectKey(logKey(record))}
                type="button"
              >
                <LogSummary record={record} />
                {badge ? (
                  <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                ) : null}
              </button>
            )
          })}
          {isLoading ? (
            <p className="empty-state">
              正在读取{logTabLabels[activeTab]}日志。
            </p>
          ) : null}
          {!isLoading && filteredRecords.length === 0 ? (
            <p className="empty-state">
              {records.length === 0
                ? `暂无${logTabLabels[activeTab]}日志。`
                : '本页没有匹配筛选条件的日志记录。'}
            </p>
          ) : null}
          <ListPager
            page={page}
            pageSize={pageSize}
            totalItems={totalItems}
            showWhenSinglePage
            isLoading={isLoading || isFetching}
            variant="admin"
            onPageChange={(nextPage) => {
              onPageChange(nextPage)
              onSelectKey(null)
            }}
          />
        </div>

        <aside className="log-detail">
          {selectedRecord ? (
            <LogDetail record={selectedRecord} />
          ) : (
            <p className="empty-state">选择一条记录查看详情。</p>
          )}
        </aside>
      </div>
    </section>
  )
}

function logBadge(
  record: LogRecord,
): { label: string; tone: StatusTone } | null {
  if (record.tab === 'access') {
    const code = record.item.status_code
    const tone: StatusTone =
      code >= 500 ? 'danger' : code >= 400 ? 'warning' : 'published'
    return { label: String(code), tone }
  }
  if (record.tab === 'login') {
    return record.item.success
      ? { label: '成功', tone: 'published' }
      : { label: '失败', tone: 'danger' }
  }
  if (record.tab === 'security') {
    const severity = record.item.severity.toLowerCase()
    const tone: StatusTone =
      severity === 'high' || severity === 'critical' || severity === 'error'
        ? 'danger'
        : severity === 'medium' || severity === 'warning'
          ? 'warning'
          : 'info'
    return { label: record.item.severity, tone }
  }
  return null
}

function isAlertRecord(record: LogRecord): boolean {
  if (record.tab === 'access') {
    return record.item.status_code >= 400
  }
  if (record.tab === 'login') {
    return !record.item.success
  }
  if (record.tab === 'security') {
    const severity = record.item.severity.toLowerCase()
    return (
      severity === 'high' ||
      severity === 'critical' ||
      severity === 'medium' ||
      severity === 'warning' ||
      severity === 'error'
    )
  }
  return true
}

function recordSearchText(record: LogRecord): string {
  if (record.tab === 'audit') {
    return [
      record.item.action,
      record.item.entity_type,
      record.item.ip,
      record.item.user_agent,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
  }
  if (record.tab === 'access') {
    return [
      record.item.access_type,
      record.item.method,
      String(record.item.status_code),
      record.item.path,
      record.item.ip,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
  }
  if (record.tab === 'login') {
    return [
      record.item.username,
      record.item.reason,
      record.item.ip,
      record.item.success ? '成功' : '失败',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
  }
  return [
    record.item.event_type,
    record.item.severity,
    record.item.path,
    record.item.ip,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function LogSummary({ record }: { record: LogRecord }) {
  if (record.tab === 'audit') {
    return (
      <span>
        <strong>{record.item.action}</strong>
        <small>
          {formatEntity(record.item.entity_type, record.item.entity_id)} ·{' '}
          {formatDate(record.item.created_at)}
        </small>
        <small>{record.item.ip ?? '未知 IP'}</small>
      </span>
    )
  }
  if (record.tab === 'access') {
    return (
      <span>
        <strong>{record.item.access_type}</strong>
        <small>
          {record.item.method} · {formatDate(record.item.created_at)}
        </small>
        <small>{record.item.path}</small>
      </span>
    )
  }
  if (record.tab === 'login') {
    return (
      <span>
        <strong>{record.item.username}</strong>
        <small>
          {record.item.success ? '登录成功' : record.item.reason ?? '登录失败'} ·{' '}
          {formatDate(record.item.created_at)}
        </small>
        <small>{record.item.ip ?? '未知 IP'}</small>
      </span>
    )
  }
  return (
    <span>
      <strong>{record.item.event_type}</strong>
      <small>{formatDate(record.item.created_at)}</small>
      <small>{record.item.path ?? '无路径'}</small>
    </span>
  )
}

function LogDetail({ record }: { record: LogRecord }) {
  const rows = detailRows(record)
  return (
    <div className="admin-detail">
      <dl className="detail-list">
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <pre className="log-json">{formatJson(detailJson(record))}</pre>
    </div>
  )
}

function detailRows(record: LogRecord): Array<{ label: string; value: string }> {
  if (record.tab === 'audit') {
    return [
      { label: '动作', value: record.item.action },
      {
        label: '对象',
        value: formatEntity(record.item.entity_type, record.item.entity_id),
      },
      {
        label: '操作者',
        value: record.item.actor_id === null ? '未知' : `#${record.item.actor_id}`,
      },
      { label: 'IP', value: record.item.ip ?? '未知' },
      { label: '时间', value: formatDate(record.item.created_at) },
      { label: 'UA', value: record.item.user_agent ?? '未知' },
    ]
  }
  if (record.tab === 'access') {
    return [
      { label: '类型', value: record.item.access_type },
      { label: '路径', value: record.item.path },
      { label: '状态', value: String(record.item.status_code) },
      {
        label: '对象',
        value: formatEntity(record.item.entity_type, record.item.entity_id),
      },
      { label: 'IP', value: record.item.ip ?? '未知' },
      { label: '时间', value: formatDate(record.item.created_at) },
      { label: 'UA', value: record.item.user_agent ?? '未知' },
    ]
  }
  if (record.tab === 'login') {
    return [
      { label: '用户', value: record.item.username },
      { label: '结果', value: record.item.success ? '成功' : '失败' },
      { label: '原因', value: record.item.reason ?? '无' },
      { label: 'IP', value: record.item.ip ?? '未知' },
      { label: '时间', value: formatDate(record.item.created_at) },
      { label: 'UA', value: record.item.user_agent ?? '未知' },
    ]
  }
  return [
    { label: '事件', value: record.item.event_type },
    { label: '等级', value: record.item.severity },
    { label: '路径', value: record.item.path ?? '无' },
    { label: 'IP', value: record.item.ip ?? '未知' },
    { label: '时间', value: formatDate(record.item.created_at) },
    { label: 'UA', value: record.item.user_agent ?? '未知' },
  ]
}

function detailJson(record: LogRecord): Record<string, unknown> | null {
  if (record.tab === 'audit') {
    return {
      before: record.item.before_json,
      after: record.item.after_json,
    }
  }
  if (record.tab === 'login') {
    return null
  }
  return record.item.detail_json
}

function logKey(record: LogRecord | null): string {
  if (!record) {
    return ''
  }
  return `${record.tab}-${record.item.id}`
}

function formatEntity(type: string | null, id: number | null): string {
  if (!type) {
    return '未关联'
  }
  return id === null ? type : `${type} #${id}`
}

function formatDate(value: string): string {
  return formatChinaDateTime(value, '未知时间')
}

function formatJson(value: Record<string, unknown> | null): string {
  if (!value) {
    return '{}'
  }
  return JSON.stringify(value, null, 2)
}
