import type { XanoCallFunctionParams, XanoCallFunctionResponse } from '@/tools/xano/types'
import type { ToolConfig } from '@/tools/types'

export const callFunctionTool: ToolConfig<XanoCallFunctionParams, XanoCallFunctionResponse> = {
  id: 'xano_call_function',
  name: 'Xano Call Function',
  description: 'Call a custom Xano API function endpoint',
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
      description: 'Function endpoint path (e.g., "/customers/search", "/reports/generate")',
    },
    method: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'HTTP method (GET, POST, PUT, PATCH, DELETE). Defaults to POST.',
    },
    data: {
      type: 'json',
      required: false,
      visibility: 'user-or-llm',
      description: 'JSON request body (for POST/PUT/PATCH)',
    },
    queryParams: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Query string parameters (e.g., "search=term&limit=10")',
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
      let url = `${base}/${group}${ep}`
      if (params.queryParams?.trim()) {
        url += `?${params.queryParams.trim()}`
      }
      return url
    },
    method: (params) => (params.method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE') || 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      const method = (params.method || 'POST').toUpperCase()
      if (method === 'GET' || method === 'DELETE') {
        return undefined
      }
      if (!params.data) return undefined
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
          message: 'Xano function executed successfully (no data returned)',
          results: null,
        },
        error: undefined,
      }
    }

    let data
    try {
      data = JSON.parse(text)
    } catch {
      return {
        success: true,
        output: {
          message: 'Xano function executed successfully',
          results: text,
        },
        error: undefined,
      }
    }

    return {
      success: true,
      output: {
        message: 'Xano function executed successfully',
        results: data,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: { type: 'json', description: 'Function response data' },
  },
}

