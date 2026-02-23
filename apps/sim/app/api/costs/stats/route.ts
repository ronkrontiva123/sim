import { createLogger } from '@sim/logger'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSession } from '@/lib/auth'
import { getEnv } from '@/lib/core/config/env'
import { generateRequestId } from '@/lib/core/utils/request'

const logger = createLogger('CostStatsAPI')

export const revalidate = 0

const CostQueryParamsSchema = z.object({
  hours: z.coerce.number().min(1).max(720).optional().default(24),
  segmentCount: z.coerce.number().min(1).max(200).optional().default(72),
})

export interface CostSegment {
  timestamp: string
  inputTokens: number
  outputTokens: number
  totalTokens: number
  estimatedCost: number
  inferenceCount: number
}

export interface ModelBreakdown {
  modelName: string
  engine: 'sim' | 'julep'
  inputTokens: number
  outputTokens: number
  totalTokens: number
  estimatedCost: number
  inferenceCount: number
}

export interface EngineBreakdown {
  engine: 'sim' | 'julep'
  inputTokens: number
  outputTokens: number
  totalTokens: number
  estimatedCost: number
  inferenceCount: number
}

export interface CostStatsResponse {
  segments: CostSegment[]
  models: ModelBreakdown[]
  engines: EngineBreakdown[]
  totalInputTokens: number
  totalOutputTokens: number
  totalTokens: number
  totalEstimatedCost: number
  totalInferences: number
  timeBounds: { start: string; end: string }
}

/** Estimate cost in USD based on model name pattern matching. Rates are per 1M tokens. */
function estimateCost(modelName: string, inputTokens: number, outputTokens: number): number {
  const name = modelName.toLowerCase()
  let inputRate = 1.0
  let outputRate = 3.0

  if (name.includes('gpt-4o-mini')) {
    inputRate = 0.15; outputRate = 0.6
  } else if (name.includes('gpt-4.1-mini') || name.includes('gpt-41-mini')) {
    inputRate = 0.4; outputRate = 1.6
  } else if (name.includes('gpt-4o')) {
    inputRate = 2.5; outputRate = 10.0
  } else if (name.includes('haiku')) {
    inputRate = 0.8; outputRate = 4.0
  } else if (name.includes('sonnet')) {
    inputRate = 3.0; outputRate = 15.0
  } else if (name.includes('opus')) {
    inputRate = 15.0; outputRate = 75.0
  }

  return (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000
}

function classifyEngine(functionName: string): 'sim' | 'julep' {
  return functionName.startsWith('julep_') ? 'julep' : 'sim'
}

export async function GET(request: NextRequest) {
  const requestId = generateRequestId()

  try {
    const session = await getSession()
    if (!session?.user?.id) {
      logger.warn(`[${requestId}] Unauthorized cost stats access attempt`)
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const clickhouseUrl = getEnv('TENSORZERO_CLICKHOUSE_URL')
    if (!clickhouseUrl) {
      return NextResponse.json(
        { error: 'TENSORZERO_CLICKHOUSE_URL is not configured' },
        { status: 503 }
      )
    }

    const { searchParams } = new URL(request.url)
    const params = CostQueryParamsSchema.parse(Object.fromEntries(searchParams.entries()))

    const now = new Date()
    const startTime = new Date(now.getTime() - params.hours * 60 * 60 * 1000)
    const segmentSeconds = Math.max(60, Math.floor((params.hours * 3600) / params.segmentCount))

    const startStr = startTime.toISOString().replace('T', ' ').replace('Z', '')
    const endStr = now.toISOString().replace('T', ' ').replace('Z', '')

    const sql = `
SELECT
  toStartOfInterval(mi.timestamp, INTERVAL ${segmentSeconds} SECOND) AS segment_ts,
  ci.function_name AS function_name,
  mi.model_name AS model_name,
  sum(mi.input_tokens) AS total_input_tokens,
  sum(mi.output_tokens) AS total_output_tokens,
  count(*) AS inference_count
FROM ModelInference mi
INNER JOIN ChatInference ci ON mi.inference_id = ci.id
WHERE mi.timestamp >= parseDateTimeBestEffort('${startStr}')
  AND mi.timestamp <= parseDateTimeBestEffort('${endStr}')
GROUP BY segment_ts, function_name, model_name
ORDER BY segment_ts ASC, function_name ASC, model_name ASC
FORMAT JSON`

    const chResponse = await fetch(`${clickhouseUrl}/`, {
      method: 'POST',
      body: sql,
      headers: { 'Content-Type': 'text/plain' },
    })

    if (!chResponse.ok) {
      const errText = await chResponse.text()
      logger.error(`[${requestId}] ClickHouse query failed`, { status: chResponse.status, errText })
      return NextResponse.json({ error: 'ClickHouse query failed' }, { status: 502 })
    }

    const chData = await chResponse.json()
    const rows: Array<{
      segment_ts: string
      function_name: string
      model_name: string
      total_input_tokens: string
      total_output_tokens: string
      inference_count: string
    }> = chData.data || []

    return NextResponse.json(
      buildResponse(rows, startTime, now, params.segmentCount, segmentSeconds),
      { status: 200 }
    )
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid parameters', details: error.errors }, { status: 400 })
    }
    const message = error instanceof Error ? error.message : 'Unknown error'
    logger.error(`[${requestId}] cost stats error`, { error: message })
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

interface ClickHouseRow {
  segment_ts: string
  function_name: string
  model_name: string
  total_input_tokens: string
  total_output_tokens: string
  inference_count: string
}

function buildResponse(
  rows: ClickHouseRow[],
  startTime: Date,
  endTime: Date,
  segmentCount: number,
  segmentSeconds: number
): CostStatsResponse {
  const segmentMap = new Map<number, CostSegment>()
  const modelMap = new Map<string, ModelBreakdown>()
  const engineMap = new Map<'sim' | 'julep', EngineBreakdown>()

  for (const row of rows) {
    const inputTokens = Number(row.total_input_tokens)
    const outputTokens = Number(row.total_output_tokens)
    const totalTokens = inputTokens + outputTokens
    const cost = estimateCost(row.model_name, inputTokens, outputTokens)
    const count = Number(row.inference_count)
    const engine = classifyEngine(row.function_name)

    // Time segments
    const segTs = new Date(row.segment_ts).getTime()
    const segIdx = Math.min(
      segmentCount - 1,
      Math.max(0, Math.floor((segTs - startTime.getTime()) / (segmentSeconds * 1000)))
    )
    const existing = segmentMap.get(segIdx)
    if (existing) {
      existing.inputTokens += inputTokens
      existing.outputTokens += outputTokens
      existing.totalTokens += totalTokens
      existing.estimatedCost += cost
      existing.inferenceCount += count
    } else {
      segmentMap.set(segIdx, {
        timestamp: new Date(startTime.getTime() + segIdx * segmentSeconds * 1000).toISOString(),
        inputTokens,
        outputTokens,
        totalTokens,
        estimatedCost: cost,
        inferenceCount: count,
      })
    }

    // Model breakdown
    const modelKey = `${row.model_name}|${engine}`
    const existingModel = modelMap.get(modelKey)
    if (existingModel) {
      existingModel.inputTokens += inputTokens
      existingModel.outputTokens += outputTokens
      existingModel.totalTokens += totalTokens
      existingModel.estimatedCost += cost
      existingModel.inferenceCount += count
    } else {
      modelMap.set(modelKey, {
        modelName: row.model_name,
        engine,
        inputTokens,
        outputTokens,
        totalTokens,
        estimatedCost: cost,
        inferenceCount: count,
      })
    }

    // Engine breakdown
    const existingEngine = engineMap.get(engine)
    if (existingEngine) {
      existingEngine.inputTokens += inputTokens
      existingEngine.outputTokens += outputTokens
      existingEngine.totalTokens += totalTokens
      existingEngine.estimatedCost += cost
      existingEngine.inferenceCount += count
    } else {
      engineMap.set(engine, {
        engine,
        inputTokens,
        outputTokens,
        totalTokens,
        estimatedCost: cost,
        inferenceCount: count,
      })
    }
  }

  // Fill in empty segments
  const segments: CostSegment[] = []
  for (let i = 0; i < segmentCount; i++) {
    const existing = segmentMap.get(i)
    if (existing) {
      segments.push(existing)
    } else {
      segments.push({
        timestamp: new Date(startTime.getTime() + i * segmentSeconds * 1000).toISOString(),
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        inferenceCount: 0,
      })
    }
  }

  const models = Array.from(modelMap.values()).sort((a, b) => b.totalTokens - a.totalTokens)
  const engines = Array.from(engineMap.values())

  const totalInputTokens = models.reduce((s, m) => s + m.inputTokens, 0)
  const totalOutputTokens = models.reduce((s, m) => s + m.outputTokens, 0)
  const totalTokens = totalInputTokens + totalOutputTokens
  const totalEstimatedCost = models.reduce((s, m) => s + m.estimatedCost, 0)
  const totalInferences = models.reduce((s, m) => s + m.inferenceCount, 0)

  return {
    segments,
    models,
    engines,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    totalEstimatedCost,
    totalInferences,
    timeBounds: { start: startTime.toISOString(), end: endTime.toISOString() },
  }
}
