import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { CostStatsResponse } from '@/app/api/costs/stats/route'

export type { CostStatsResponse }

export const costKeys = {
  all: ['costs'] as const,
  stats: (hours: number) => [...costKeys.all, 'stats', hours] as const,
}

async function fetchCostStats(hours: number): Promise<CostStatsResponse> {
  const params = new URLSearchParams()
  params.set('hours', String(hours))

  const response = await fetch(`/api/costs/stats?${params.toString()}`)
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || 'Failed to fetch cost stats')
  }
  return response.json()
}

interface UseCostStatsOptions {
  enabled?: boolean
  refetchInterval?: number | false
}

export function useCostStats(hours: number = 24, options?: UseCostStatsOptions) {
  return useQuery({
    queryKey: costKeys.stats(hours),
    queryFn: () => fetchCostStats(hours),
    enabled: options?.enabled ?? true,
    refetchInterval: options?.refetchInterval ?? false,
    staleTime: 0,
    placeholderData: keepPreviousData,
  })
}

