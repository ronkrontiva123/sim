import { callFunctionTool } from '@/tools/xano/call_function'
import { deleteTool } from '@/tools/xano/delete'
import { getRecordTool } from '@/tools/xano/get_record'
import { insertTool } from '@/tools/xano/insert'
import { queryTool } from '@/tools/xano/query'
import { updateTool } from '@/tools/xano/update'

export const xanoQueryTool = queryTool
export const xanoGetRecordTool = getRecordTool
export const xanoInsertTool = insertTool
export const xanoUpdateTool = updateTool
export const xanoDeleteTool = deleteTool
export const xanoCallFunctionTool = callFunctionTool

