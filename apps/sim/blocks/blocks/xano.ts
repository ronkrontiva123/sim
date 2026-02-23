import { XanoIcon } from '@/components/icons'
import { AuthMode, type BlockConfig } from '@/blocks/types'
import type { XanoResponse } from '@/tools/xano/types'

export const XanoBlock: BlockConfig<XanoResponse> = {
  type: 'xano',
  name: 'Xano',
  description: 'Use Xano backend API',
  authMode: AuthMode.ApiKey,
  longDescription:
    'Integrate Xano into the workflow. Supports querying records, getting single records, creating, updating, and deleting records, plus calling custom function endpoints with tenant-scoped JWT authentication.',
  category: 'tools',
  bgColor: '#0D1117',
  icon: XanoIcon,
  subBlocks: [
    {
      id: 'operation',
      title: 'Operation',
      type: 'dropdown',
      options: [
        { label: 'Query Records', id: 'query' },
        { label: 'Get Record', id: 'get_record' },
        { label: 'Create Record', id: 'insert' },
        { label: 'Update Record', id: 'update' },
        { label: 'Delete Record', id: 'delete' },
        { label: 'Call Function', id: 'call_function' },
      ],
      value: () => 'query',
    },
    {
      id: 'baseUrl',
      title: 'Base URL',
      type: 'short-input',
      placeholder: 'https://x123-abcd-1234.us-east-1.xano.io',
      password: true,
      required: true,
    },
    {
      id: 'apiGroup',
      title: 'API Group',
      type: 'short-input',
      placeholder: 'api:v1',
      required: true,
    },
    {
      id: 'apiToken',
      title: 'Auth Token (JWT)',
      type: 'short-input',
      placeholder: 'JWT auth token for tenant-scoped access',
      password: true,
      required: true,
    },
    {
      id: 'endpoint',
      title: 'Endpoint',
      type: 'short-input',
      placeholder: '/customers',
      required: true,
    },
    {
      id: 'recordId',
      title: 'Record ID',
      type: 'short-input',
      placeholder: 'Record ID',
      required: true,
      condition: { field: 'operation', value: ['get_record', 'update', 'delete'] },
    },
    {
      id: 'data',
      title: 'Data',
      type: 'code',
      placeholder: '{\n  "field1": "value1",\n  "field2": "value2"\n}',
      condition: { field: 'operation', value: ['insert', 'update', 'call_function'] },
    },
    {
      id: 'queryParams',
      title: 'Query Parameters',
      type: 'short-input',
      placeholder: 'status=active&sort=created_at',
      condition: { field: 'operation', value: ['query', 'call_function'] },
    },
    {
      id: 'page',
      title: 'Page',
      type: 'short-input',
      placeholder: '1',
      condition: { field: 'operation', value: 'query' },
    },
    {
      id: 'perPage',
      title: 'Per Page',
      type: 'short-input',
      placeholder: '50',
      condition: { field: 'operation', value: 'query' },
    },
    {
      id: 'method',
      title: 'HTTP Method',
      type: 'dropdown',
      options: [
        { label: 'POST', id: 'POST' },
        { label: 'GET', id: 'GET' },
        { label: 'PUT', id: 'PUT' },
        { label: 'PATCH', id: 'PATCH' },
        { label: 'DELETE', id: 'DELETE' },
      ],
      value: () => 'POST',
      condition: { field: 'operation', value: 'call_function' },
    },
  ],
  tools: {
    access: [
      'xano_query',
      'xano_get_record',
      'xano_insert',
      'xano_update',
      'xano_delete',
      'xano_call_function',
    ],
    config: {
      tool: (params) => `xano_${params.operation}`,
      params: (params) => {
        const { operation, data, ...rest } = params

        let parsedData
        if (data && typeof data === 'string' && data.trim()) {
          try {
            parsedData = JSON.parse(data)
          } catch (parseError) {
            const errorMsg = parseError instanceof Error ? parseError.message : 'Unknown JSON error'
            throw new Error(`Invalid JSON data format: ${errorMsg}`)
          }
        } else if (data && typeof data === 'object') {
          parsedData = data
        }

        const result = { ...rest }
        if (parsedData !== undefined) {
          result.data = parsedData
        }
        return result
      },
    },
  },
  inputs: {
    operation: { type: 'string', description: 'Operation to perform' },
    baseUrl: { type: 'string', description: 'Xano workspace API base URL' },
    apiGroup: { type: 'string', description: 'API group path (e.g., api:v1)' },
    apiToken: { type: 'string', description: 'JWT auth token' },
    endpoint: { type: 'string', description: 'API endpoint path' },
    recordId: { type: 'string', description: 'Record ID for get/update/delete' },
    data: { type: 'json', description: 'JSON data for create/update' },
    queryParams: { type: 'string', description: 'Query string parameters' },
    page: { type: 'number', description: 'Page number for pagination' },
    perPage: { type: 'number', description: 'Records per page' },
    method: { type: 'string', description: 'HTTP method for call_function' },
  },
  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: { type: 'json', description: 'Response data from Xano' },
  },
}

