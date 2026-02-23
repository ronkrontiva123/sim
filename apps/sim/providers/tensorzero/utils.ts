import { createLogger } from '@sim/logger'

const logger = createLogger('TensorZeroStream')

/**
 * TensorZero streaming response format (SSE):
 * Each chunk is a JSON object with:
 *   - inference_id: string
 *   - episode_id: string
 *   - variant_name: string
 *   - raw: string (content delta)
 *   - usage: { input_tokens: number, output_tokens: number }
 * Final message is `data: [DONE]`
 */
export interface TensorZeroStreamChunk {
  inference_id: string
  episode_id: string
  variant_name: string
  raw: string
  usage: {
    input_tokens: number
    output_tokens: number
  }
}

export interface TensorZeroUsage {
  input_tokens: number
  output_tokens: number
}

/**
 * Creates a ReadableStream from a TensorZero SSE streaming response.
 * Parses each SSE event, extracts the content delta from `raw`, and
 * calls onComplete with the accumulated content and final usage when done.
 */
export function createReadableStreamFromTensorZeroStream(
  response: Response,
  onComplete?: (content: string, usage: TensorZeroUsage, metadata: { inferenceId: string; episodeId: string; variantName: string }) => void
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let accumulatedContent = ''
  let lastUsage: TensorZeroUsage = { input_tokens: 0, output_tokens: 0 }
  let inferenceId = ''
  let episodeId = ''
  let variantName = ''

  return new ReadableStream({
    async start(controller) {
      const reader = response.body?.getReader()
      if (!reader) {
        controller.close()
        return
      }

      const decoder = new TextDecoder()
      let buffer = ''

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed || trimmed.startsWith(':')) continue

            if (trimmed.startsWith('data: ')) {
              const data = trimmed.slice(6).trim()
              if (data === '[DONE]') {
                continue
              }

              try {
                const chunk = JSON.parse(data) as TensorZeroStreamChunk
                inferenceId = chunk.inference_id || inferenceId
                episodeId = chunk.episode_id || episodeId
                variantName = chunk.variant_name || variantName

                if (chunk.raw) {
                  accumulatedContent += chunk.raw
                  controller.enqueue(encoder.encode(chunk.raw))
                }

                if (chunk.usage) {
                  lastUsage = chunk.usage
                }
              } catch (parseError) {
                logger.warn('Failed to parse TensorZero stream chunk', {
                  data,
                  error: parseError instanceof Error ? parseError.message : 'Unknown error',
                })
              }
            }
          }
        }

        if (onComplete) {
          onComplete(accumulatedContent, lastUsage, {
            inferenceId,
            episodeId,
            variantName,
          })
        }

        controller.close()
      } catch (error) {
        logger.error('Error reading TensorZero stream', {
          error: error instanceof Error ? error.message : 'Unknown error',
        })
        controller.error(error)
      }
    },
  })
}

