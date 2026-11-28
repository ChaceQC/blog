import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { invalidateSiteNavCaches } from '../../app/queryInvalidation.ts'
import { useAdminFeedback } from '../../components/adminFeedbackContext.ts'
import { usePagedItems } from '../../hooks/usePagedItems.ts'
import {
  createAdminSiteNavItem,
  deleteAdminSiteNavItem,
  listAdminSiteNavGroups,
  listAdminSiteNavItems,
  updateAdminSiteNavItem,
} from './adminApi.ts'
import {
  emptySiteForm,
  siteFormToPayload,
  siteToForm,
} from './siteNavForm.ts'

import type { AuthSession } from '../auth/session.ts'
import type { AdminSiteNavItem, AdminSiteNavItemListResponse } from './types.ts'
import type { SiteNavForm } from './siteNavForm.ts'

const LIST_PAGE_SIZE = 10

export function useAdminSiteNavEditor(session: AuthSession | null) {
  const queryClient = useQueryClient()
  const { notify } = useAdminFeedback()
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null)
  const [siteDraftForm, setSiteDraftForm] = useState<SiteNavForm | null>(null)
  const [siteNotice, setSiteNotice] = useState<string | null>(null)
  const [listPage, setListPage] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [groupFilterId, setGroupFilterId] = useState<number | 'all'>('all')

  const sitesQuery = useQuery({
    queryKey: ['admin-site-nav-items'],
    queryFn: listAdminSiteNavItems,
  })
  const groupsQuery = useQuery({
    queryKey: ['admin-site-nav-groups'],
    queryFn: listAdminSiteNavGroups,
  })
  const sites = useMemo(() => sitesQuery.data?.items ?? [], [sitesQuery.data])
  const groups = useMemo(() => groupsQuery.data?.items ?? [], [groupsQuery.data])

  const filteredSites = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return sites.filter((site) => {
      if (groupFilterId !== 'all' && site.group_id !== groupFilterId) {
        return false
      }
      if (!keyword) {
        return true
      }
      return (
        site.title.toLowerCase().includes(keyword) ||
        site.url.toLowerCase().includes(keyword) ||
        (site.description ?? '').toLowerCase().includes(keyword) ||
        (site.group_name ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [groupFilterId, searchQuery, sites])

  const { safePage: safeListPage, visibleItems: visibleSites } = usePagedItems(
    filteredSites,
    listPage,
    LIST_PAGE_SIZE,
  )
  const selectedSite = useMemo(
    () =>
      sites.find((site) => site.id === selectedSiteId) ??
      filteredSites[0] ??
      sites[0] ??
      null,
    [filteredSites, selectedSiteId, sites],
  )
  const loadedSiteForm = useMemo(
    () => (selectedSite ? siteToForm(selectedSite) : emptySiteForm),
    [selectedSite],
  )
  const siteForm = siteDraftForm ?? loadedSiteForm
  const isCreatingSite = selectedSiteId === null && siteDraftForm !== null
  const hasUnsavedChanges = useMemo(() => {
    if (isCreatingSite) {
      return (
        siteForm.title.trim().length > 0 ||
        siteForm.url.trim().length > 0 ||
        siteForm.description.trim().length > 0
      )
    }
    if (!selectedSite) {
      return false
    }
    return JSON.stringify(siteForm) !== JSON.stringify(loadedSiteForm)
  }, [isCreatingSite, loadedSiteForm, selectedSite, siteForm])

  const saveSiteMutation = useMutation({
    mutationFn: async () => {
      if (!session) {
        throw new Error('当前会话已失效')
      }
      const payload = siteFormToPayload(siteForm)
      if (isCreatingSite || !selectedSite) {
        return createAdminSiteNavItem(payload, session.csrfToken)
      }
      return updateAdminSiteNavItem(selectedSite.id, payload, session.csrfToken)
    },
    onSuccess: (site) => {
      setSelectedSiteId(site.id)
      setSiteDraftForm(null)
      void invalidateSiteNavCaches(queryClient)
      const message = isCreatingSite ? '导航已创建' : '导航已保存'
      setSiteNotice(message)
      notify(message, 'success')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '导航保存失败'
      setSiteNotice(message)
      notify(message, 'error')
    },
  })

  const deleteSiteMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedSite || isCreatingSite) {
        throw new Error('当前导航无法删除')
      }
      return deleteAdminSiteNavItem(selectedSite.id, session.csrfToken)
    },
    onSuccess: (site) => {
      queryClient.setQueryData<AdminSiteNavItemListResponse>(
        ['admin-site-nav-items'],
        (current) => removeSiteNavListItem(current, site.id),
      )
      setSelectedSiteId(null)
      setSiteDraftForm(null)
      void invalidateSiteNavCaches(queryClient)
      setSiteNotice('导航已删除')
      notify('导航已删除', 'info')
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : '删除失败'
      setSiteNotice(message)
      notify(message, 'error')
    },
  })

  function startCreatingSite() {
    setSelectedSiteId(null)
    setSiteDraftForm(emptySiteForm)
    setSiteNotice('正在新建导航')
  }

  function selectSite(site: AdminSiteNavItem) {
    setSelectedSiteId(site.id)
    setSiteDraftForm(null)
    setSiteNotice(null)
  }

  function updateSiteForm<Key extends keyof SiteNavForm>(
    key: Key,
    value: SiteNavForm[Key],
  ) {
    setSiteDraftForm((current) => ({ ...(current ?? siteForm), [key]: value }))
  }

  return {
    deleteSiteMutation,
    filteredSites,
    groupFilterId,
    groups,
    groupsQuery,
    hasUnsavedChanges,
    isCreatingSite,
    listPageSize: LIST_PAGE_SIZE,
    safeListPage,
    saveSiteMutation,
    searchQuery,
    selectSite,
    selectedSite,
    setGroupFilterId: (value: number | 'all') => {
      setGroupFilterId(value)
      setListPage(0)
    },
    setListPage,
    setSearchQuery: (value: string) => {
      setSearchQuery(value)
      setListPage(0)
    },
    siteForm,
    siteNotice,
    sites,
    sitesQuery,
    startCreatingSite,
    updateSiteForm,
    visibleSites,
  }
}

function removeSiteNavListItem(
  current: AdminSiteNavItemListResponse | undefined,
  siteId: number,
): AdminSiteNavItemListResponse {
  if (!current) {
    return { items: [] }
  }
  return {
    ...current,
    items: current.items.filter((item) => item.id !== siteId),
  }
}
