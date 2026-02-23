import type { ToolResponse } from '@/tools/types'

/**
 * Base parameters shared by all Xano operations.
 * Uses JWT-based tenant-scoped authentication.
 */
export interface XanoBaseParams {
  /** Xano workspace API base URL (e.g., https://x123-abcd-1234.us-east-1.xano.io) */
  baseUrl: string
  /** JWT auth token (contains tenant_id for tenant-scoped access) */
  apiToken: string
  /** API group path (e.g., "api:v1") */
  apiGroup: string
}

/** Parameters for querying records from a Xano endpoint */
export interface XanoQueryParams extends XanoBaseParams {
  endpoint: string
  queryParams?: string
  page?: number
  perPage?: number
}

/** Parameters for getting a single record by ID */
export interface XanoGetRecordParams extends XanoBaseParams {
  endpoint: string
  recordId: string
}

/** Parameters for inserting (creating) a record */
export interface XanoInsertParams extends XanoBaseParams {
  endpoint: string
  data: any
}

/** Parameters for updating a record */
export interface XanoUpdateParams extends XanoBaseParams {
  endpoint: string
  recordId: string
  data: any
}

/** Parameters for deleting a record */
export interface XanoDeleteParams extends XanoBaseParams {
  endpoint: string
  recordId: string
}

/** Parameters for calling a custom Xano function endpoint */
export interface XanoCallFunctionParams extends XanoBaseParams {
  endpoint: string
  method?: string
  data?: any
  queryParams?: string
}

/** Base response for all Xano operations */
export interface XanoBaseResponse extends ToolResponse {
  output: {
    message: string
    results: any
  }
  error?: string
}

export interface XanoQueryResponse extends XanoBaseResponse {}
export interface XanoGetRecordResponse extends XanoBaseResponse {}
export interface XanoInsertResponse extends XanoBaseResponse {}
export interface XanoUpdateResponse extends XanoBaseResponse {}
export interface XanoDeleteResponse extends XanoBaseResponse {}
export interface XanoCallFunctionResponse extends XanoBaseResponse {}

/** Union response type used by the block */
export interface XanoResponse extends XanoBaseResponse {}

