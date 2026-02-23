import type { XanoGetRecordParams, XanoGetRecordResponse } from '@/tools/xano/types'
import type { ToolConfig } from '@/tools/types'

export const getRecordTool: ToolConfig<XanoGetRecordParams, XanoGetRecordResponse> = {
  id: 'xano_get_record',
  name: 'Xano Get Record',
  description: 'Get a single record by ID from a Xano API endpoint',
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
    recordId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The record ID to retrieve',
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
      return `${base}/${group}${ep}/${params.recordId}`
    },
    method: 'GET',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    }),
  },

  transformResponse: async (response: Response) => {
    let data
    try {
      data = await response.json()
    } catch (parseError) {
      throw new Error(`Failed to parse Xano response: ${parseError}`)
    }

    if (!data || (typeof data === 'object' && Object.keys(data).length === 0)) {
      return {
        success: true,
        output: {
          message: 'No record found with the specified ID',
          results: data,
        },
        error: undefined,
      }
    }

    return {
      success: true,
      output: {
        message: 'Successfully retrieved record from Xano',
        results: data,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: { type: 'json', description: 'The retrieved record' },
  },
}

