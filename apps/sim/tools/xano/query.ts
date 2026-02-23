import type { XanoQueryParams, XanoQueryResponse } from '@/tools/xano/types'
import type { ToolConfig } from '@/tools/types'

export const queryTool: ToolConfig<XanoQueryParams, XanoQueryResponse> = {
  id: 'xano_query',
  name: 'Xano Query',
  description: 'Query records from a Xano API endpoint',
  version: '1.0',

  params: {
    baseUrl: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Xano workspace API base URL (e.g., https://x123-abcd-1234.us-east-1.xano.io)',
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
    queryParams: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Query string parameters (e.g., "status=active&sort=created_at")',
    },
    page: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Page number for pagination (default: 1)',
    },
    perPage: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Records per page (default: 50)',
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

      const qParts: string[] = []
      if (params.queryParams?.trim()) {
        qParts.push(params.queryParams.trim())
      }
      if (params.page !== undefined && params.page !== null) {
        qParts.push(`page=${Number(params.page)}`)
      }
      if (params.perPage !== undefined && params.perPage !== null) {
        qParts.push(`per_page=${Number(params.perPage)}`)
      }
      if (qParts.length > 0) {
        url += `?${qParts.join('&')}`
      }
      return url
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

    // Xano may return { items: [...], curPage, nextPage, prevPage, itemsReceived, itemsTotal }
    // or a plain array
    const items = Array.isArray(data) ? data : data?.items ?? data
    const rowCount = Array.isArray(items) ? items.length : 0

    if (rowCount === 0) {
      return {
        success: true,
        output: {
          message: 'No records found matching the query criteria',
          results: data,
        },
        error: undefined,
      }
    }

    return {
      success: true,
      output: {
        message: `Successfully queried ${rowCount} record${rowCount === 1 ? '' : 's'} from Xano`,
        results: data,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: { type: 'json', description: 'Records returned from the query (may include pagination metadata)' },
  },
}

