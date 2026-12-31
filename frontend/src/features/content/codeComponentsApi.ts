import {
  apiDeleteEncrypted,
  apiGetEncrypted,
  apiPatchEncrypted,
  apiPostEncrypted,
} from '../../api/client.ts'

import type {
  AdminCodeComponentItem,
  AdminCodeComponentListResponse,
  CodeComponentFormPayload,
} from './types.ts'

export function listAdminCodeComponents(
  limit = 100,
  offset = 0,
): Promise<AdminCodeComponentListResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  return apiGetEncrypted<AdminCodeComponentListResponse>(
    `/admin/code-components?${params.toString()}`,
    'content-v1',
  )
}

export function getAdminCodeComponent(
  id: number,
): Promise<AdminCodeComponentItem> {
  return apiGetEncrypted<AdminCodeComponentItem>(
    `/admin/code-components/${id}`,
    'content-v1',
  )
}

export function createAdminCodeComponent(
  payload: CodeComponentFormPayload,
  csrfToken: string,
): Promise<AdminCodeComponentItem> {
  return apiPostEncrypted<CodeComponentFormPayload, AdminCodeComponentItem>(
    '/admin/code-components',
    payload,
    'content-v1',
    { csrfToken, encryptRequest: true },
  )
}

export function updateAdminCodeComponent(
  id: number,
  payload: CodeComponentFormPayload,
  csrfToken: string,
): Promise<AdminCodeComponentItem> {
  return apiPatchEncrypted<CodeComponentFormPayload, AdminCodeComponentItem>(
    `/admin/code-components/${id}`,
    payload,
    'content-v1',
    { csrfToken, encryptRequest: true },
  )
}

export function deleteAdminCodeComponent(
  id: number,
  csrfToken: string,
): Promise<AdminCodeComponentItem> {
  return apiDeleteEncrypted<AdminCodeComponentItem>(
    `/admin/code-components/${id}`,
    'content-v1',
    { csrfToken },
  )
}
