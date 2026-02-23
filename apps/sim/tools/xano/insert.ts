import type { XanoInsertParams, XanoInsertResponse } from '@/tools/xano/types'
import type { ToolConfig } from '@/tools/types'

export const insertTool: ToolConfig<XanoInsertParams, XanoInsertResponse> = {
  id: 'xano_insert',
  name: 'Xano Insert',
  description: 'Create a new record via a Xano API endpoint',
  version: '1.0',

  params: {
    baseUrl: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Xano workspace API base URL',
    },
    apiGroup: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'API group path (e.g., "api:v1")',
    },
    endpoint: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'API endpoint path (e.g., "/customers", "/events", "/segments")',
    },
    data: {
      type: 'json',
      required: true,
      visibility: 'user-or-llm',
      description: 'JSON data for the new record',
    },
    apiToken: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'JWT auth token for tenant-scoped access',
    },
  },

  request: {
    url: (params) => {
      const base = params.baseUrl.replace(/\/$/, '')
      const group = params.apiGroup.replace(/^\//, '').replace(/\/$/, '')
      const ep = params.endpoint.startsWith('/') ? params.endpoint : `/${params.endpoint}`
      return `${base}/${group}${ep}`
    },
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      if (typeof params.data === 'string') {
        try {
          return JSON.parse(params.data)
        } catch {
          return params.data
        }
      }
      return params.data
    },
  },

  transformResponse: async (response: Response) => {
    const text = await response.text()

    if (!text || text.trim() === '') {
      return {
        success: true,
        output: {
          message: 'Successfully created record in Xano (no data returned)',
          results: null,
        },
        error: undefined,
      }
    }

    let data
    try {
      data = JSON.parse(text)
    } catch (parseError) {
      throw new Error(`Failed to parse Xano response: ${parseError}`)
    }

    return {
      success: true,
      output: {
        message: 'Successfully created record in Xano',
        results: data,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: { type: 'json', description: 'The created record' },
  },
}

