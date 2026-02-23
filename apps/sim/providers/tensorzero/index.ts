import { createLogger } from '@sim/logger'
import { env } from '@/lib/core/config/env'
import type { StreamingExecution } from '@/executor/types'
import { getProviderDefaultModel, getProviderModels } from '@/providers/models'
import type {
  ProviderConfig,
  ProviderRequest,
  ProviderResponse,
} from '@/providers/types'
import { ProviderError } from '@/providers/types'
import { createReadableStreamFromTensorZeroStream } from '@/providers/tensorzero/utils'
import type { TensorZeroUsage } from '@/providers/tensorzero/utils'
import { useProvidersStore } from '@/stores/providers'

const logger = createLogger('TensorZeroProvider')
const TENSORZERO_VERSION = '1.0.0'

/** TensorZero non-streaming response shape */
interface TensorZeroResponse {
  inference_id: string
  episode_id: string
  variant_name: string
  content: Array<{ type: string; text: string }>
  usage: TensorZeroUsage
}

/**
 * Resolves the TensorZero base URL from request or environment.
 */
function getBaseUrl(request?: ProviderRequest): string {
  return (
    (request?.azureEndpoint || env.TENSORZERO_BASE_URL || 'http://tensorzero:3030').replace(
      /\/$/,
      ''
    )
  )
}

/**
 * Builds HTTP headers for TensorZero requests.
 */
function buildHeaders(request?: ProviderRequest): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  const apiKey = request?.apiKey || env.TENSORZERO_API_KEY
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }
  return headers
}

/**
 * Maps Sim's ProviderRequest messages into TensorZero input format.
 */
function buildTensorZeroInput(request: ProviderRequest): {
  system?: string
  messages: Array<{ role: string; content: string }>
} {
  const messages: Array<{ role: string; content: string }> = []

  if (request.context) {
    messages.push({ role: 'user', content: request.context })
  }

  if (request.messages) {
    for (const msg of request.messages) {
      if (msg.content != null) {
        messages.push({ role: msg.role, content: msg.content })
      }
    }
  }

  return {
    ...(request.systemPrompt ? { system: request.systemPrompt } : {}),
    messages,
  }
}

/**
 * Extracts the TensorZero function_name from the model identifier.
 * Model format: "tensorzero/<function_name>"
 */
function extractFunctionName(model: string): string {
  return model.replace(/^tensorzero\//, '')
}

/**
 * Extracts text content from TensorZero response content array.
 */
function extractContent(content: TensorZeroResponse['content']): string {
  return content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
}

export const tensorzeroProvider: ProviderConfig = {
  id: 'tensorzero',
  name: 'TensorZero',
  description: 'TensorZero LLM gateway with unified inference routing and observability',
  version: TENSORZERO_VERSION,
  models: getProviderModels('tensorzero'),
  defaultModel: getProviderDefaultModel('tensorzero'),

  async initialize() {
    if (typeof window !== 'undefined') {
      logger.info('Skipping TensorZero initialization on client side')
      return
    }

    const baseUrl = getBaseUrl()
    if (baseUrl === 'http://tensorzero:3030' && !env.TENSORZERO_BASE_URL) {
      logger.info('Using default TensorZero URL: http://tensorzero:3030')
    }

    try {
      const headers = buildHeaders()
      const response = await fetch(`${baseUrl}/status`, { headers })
      if (!response.ok) {
        useProvidersStore.getState().setProviderModels('tensorzero', [])
        logger.warn('TensorZero service is not available. The provider will be disabled.')
        return
      }

      logger.info('TensorZero gateway is available', { baseUrl })
    } catch (error) {
      logger.warn('TensorZero initialization failed. The provider will be disabled.', {
        error: error instanceof Error ? error.message : 'Unknown error',
      })
    }
  },

  executeRequest: async (
    request: ProviderRequest
  ): Promise<ProviderResponse | StreamingExecution> => {
    logger.info('Preparing TensorZero request', {
      model: request.model,
      hasSystemPrompt: !!request.systemPrompt,
      hasMessages: !!request.messages?.length,
      stream: !!request.stream,
    })

    const baseUrl = getBaseUrl(request)
    const headers = buildHeaders(request)
    const functionName = extractFunctionName(request.model)
    const input = buildTensorZeroInput(request)

    // Build the TensorZero inference payload
    const payload: Record<string, unknown> = {
      function_name: functionName,
      input,
      stream: !!request.stream,
    }

    // Add optional inference parameters
    if (request.temperature !== undefined || request.maxTokens != null) {
      const params: Record<string, unknown> = {}
      if (request.temperature !== undefined) params.temperature = request.temperature
      if (request.maxTokens != null) params.max_tokens = request.maxTokens
      payload.params = params
    }

    const providerStartTime = Date.now()
    const providerStartTimeISO = new Date(providerStartTime).toISOString()

    try {
      if (request.stream) {
        logger.info('Using streaming response for TensorZero request')

        const response = await fetch(`${baseUrl}/inference`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        })

        if (!response.ok) {
          const errorText = await response.text()
          throw new Error(`TensorZero request failed (${response.status}): ${errorText}`)
        }

        const streamingResult = {
          stream: createReadableStreamFromTensorZeroStream(
            response,
            (content, usage, _metadata) => {
              streamingResult.execution.output.content = content
              streamingResult.execution.output.tokens = {
                input: usage.input_tokens,
                output: usage.output_tokens,
                total: usage.input_tokens + usage.output_tokens,
              }

              const streamEndTime = Date.now()
              const streamEndTimeISO = new Date(streamEndTime).toISOString()

              if (streamingResult.execution.output.providerTiming) {
                streamingResult.execution.output.providerTiming.endTime = streamEndTimeISO
                streamingResult.execution.output.providerTiming.duration =
                  streamEndTime - providerStartTime

                if (streamingResult.execution.output.providerTiming.timeSegments?.[0]) {
                  streamingResult.execution.output.providerTiming.timeSegments[0].endTime =
                    streamEndTime
                  streamingResult.execution.output.providerTiming.timeSegments[0].duration =
                    streamEndTime - providerStartTime
                }
              }
            }
          ),
          execution: {
            success: true,
            output: {
              content: '',
              model: request.model,
              tokens: { input: 0, output: 0, total: 0 },
              toolCalls: undefined,
              providerTiming: {
                startTime: providerStartTimeISO,
                endTime: new Date().toISOString(),
                duration: Date.now() - providerStartTime,
                timeSegments: [
                  {
                    type: 'model' as const,
                    name: 'Streaming response',
                    startTime: providerStartTime,
                    endTime: Date.now(),
                    duration: Date.now() - providerStartTime,
                  },
                ],
              },
              cost: { input: 0, output: 0, total: 0 },
            },
            logs: [],
            metadata: {
              startTime: providerStartTimeISO,
              endTime: new Date().toISOString(),
              duration: Date.now() - providerStartTime,
            },
          },
        } as StreamingExecution

        return streamingResult
      }

      // Non-streaming request
      const response = await fetch(`${baseUrl}/inference`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(`TensorZero request failed (${response.status}): ${errorText}`)
      }

      const data = (await response.json()) as TensorZeroResponse
      const content = extractContent(data.content)
      const providerEndTime = Date.now()
      const providerEndTimeISO = new Date(providerEndTime).toISOString()
      const totalDuration = providerEndTime - providerStartTime

      logger.info('TensorZero inference complete', {
        inferenceId: data.inference_id,
        episodeId: data.episode_id,
        variantName: data.variant_name,
        inputTokens: data.usage.input_tokens,
        outputTokens: data.usage.output_tokens,
        duration: totalDuration,
      })

      return {
        content,
        model: request.model,
        tokens: {
          input: data.usage.input_tokens,
          output: data.usage.output_tokens,
          total: data.usage.input_tokens + data.usage.output_tokens,
        },
        timing: {
          startTime: providerStartTimeISO,
          endTime: providerEndTimeISO,
          duration: totalDuration,
          timeSegments: [
            {
              type: 'model',
              name: 'TensorZero inference',
              startTime: providerStartTime,
              endTime: providerEndTime,
              duration: totalDuration,
            },
          ],
        },
      } as ProviderResponse
    } catch (error) {
      const providerEndTime = Date.now()
      const providerEndTimeISO = new Date(providerEndTime).toISOString()
      const totalDuration = providerEndTime - providerStartTime

      const errorMessage = error instanceof Error ? error.message : String(error)

      logger.error('Error in TensorZero request:', {
        error: errorMessage,
        duration: totalDuration,
      })

      throw new ProviderError(errorMessage, {
        startTime: providerStartTimeISO,
        endTime: providerEndTimeISO,
        duration: totalDuration,
      })
    }
  },
}
