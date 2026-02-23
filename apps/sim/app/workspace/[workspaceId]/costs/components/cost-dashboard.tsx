'use client'

import { useMemo, useState } from 'react'
import { DollarSign, Loader2, Zap } from 'lucide-react'
import { cn } from '@/lib/core/utils/cn'
import { LineChart } from '@/app/workspace/[workspaceId]/logs/components/dashboard/components'
import type { CostStatsResponse } from '@/hooks/queries/costs'
import { useCostStats } from '@/hooks/queries/costs'

const TIME_RANGES = [
  { label: '1h', hours: 1 },
  { label: '6h', hours: 6 },
  { label: '24h', hours: 24 },
  { label: '7d', hours: 168 },
  { label: '30d', hours: 720 },
] as const

function formatCost(cost: number): string {
  if (cost < 0.01) return `$${cost.toFixed(4)}`
  if (cost < 1) return `$${cost.toFixed(3)}`
  return `$${cost.toFixed(2)}`
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`
  return String(tokens)
}

function SummaryCard({
  title,
  value,
  chartData,
  color,
  isLoading,
}: {
  title: string
  value: string
  chartData: Array<{ timestamp: string; value: number }>
  color: string
  isLoading: boolean
}) {
  return (
    <div className='flex flex-col overflow-hidden rounded-[6px] bg-[var(--surface-2)] dark:bg-[var(--surface-2)]'>
      <div className='flex min-w-0 items-center justify-between gap-[8px] bg-[var(--surface-3)] px-[16px] py-[9px] dark:bg-[var(--surface-3)]'>
        <span className='min-w-0 truncate font-medium text-[var(--text-primary)] text-sm'>
          {title}
        </span>
        <span className='flex-shrink-0 font-medium text-[var(--text-secondary)] text-sm'>
          {value}
        </span>
      </div>
      <div className='flex-1 overflow-y-auto rounded-t-[6px] bg-[var(--surface-2)] px-[14px] py-[10px] dark:bg-[var(--surface-1)]'>
        {isLoading ? (
          <div className='flex h-[166px] items-center justify-center'>
            <Loader2 className='h-[16px] w-[16px] animate-spin text-[var(--text-secondary)]' />
          </div>
        ) : (
          <LineChart data={chartData} label='' color={color} unit='' />
        )}
      </div>
    </div>
  )
}

function ModelTable({ stats }: { stats: CostStatsResponse }) {
  return (
    <div className='flex h-full flex-col overflow-hidden rounded-[6px] bg-[var(--surface-2)] dark:bg-[var(--surface-1)]'>
      <div className='flex-shrink-0 rounded-t-[6px] bg-[var(--surface-3)] px-[24px] py-[10px] dark:bg-[var(--surface-3)]'>
        <div className='flex items-center gap-[16px]'>
          <span className='w-[200px] flex-shrink-0 font-medium text-[12px] text-[var(--text-tertiary)]'>
            Model
          </span>
          <span className='w-[80px] flex-shrink-0 font-medium text-[12px] text-[var(--text-tertiary)]'>
            Engine
          </span>
          <span className='w-[100px] flex-shrink-0 text-right font-medium text-[12px] text-[var(--text-tertiary)]'>
            Input Tokens
          </span>
          <span className='w-[100px] flex-shrink-0 text-right font-medium text-[12px] text-[var(--text-tertiary)]'>
            Output Tokens
          </span>
          <span className='w-[80px] flex-shrink-0 text-right font-medium text-[12px] text-[var(--text-tertiary)]'>
            Calls
          </span>
          <span className='flex-1 text-right font-medium text-[12px] text-[var(--text-tertiary)]'>
            Est. Cost
          </span>
        </div>
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {stats.models.length === 0 ? (
          <div className='flex h-[100px] items-center justify-center text-[13px] text-[var(--text-secondary)]'>
            No inference data yet
          </div>
        ) : (
          stats.models.map((model) => (
            <div
              key={`${model.modelName}-${model.engine}`}
              className='flex items-center gap-[16px] border-b border-[var(--border-1)] px-[24px] py-[10px] last:border-0'
            >
              <span className='w-[200px] flex-shrink-0 truncate text-[13px] text-[var(--text-primary)]'>
                {model.modelName}
              </span>
              <span className='w-[80px] flex-shrink-0'>
                <span
                  className={cn(
                    'inline-flex rounded-full px-[8px] py-[2px] text-[11px] font-medium',
                    model.engine === 'sim'
                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                      : 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'
                  )}
                >
                  {model.engine}
                </span>
              </span>
              <span className='w-[100px] flex-shrink-0 text-right text-[13px] text-[var(--text-secondary)]'>
                {formatTokens(model.inputTokens)}
              </span>
              <span className='w-[100px] flex-shrink-0 text-right text-[13px] text-[var(--text-secondary)]'>
                {formatTokens(model.outputTokens)}
              </span>
              <span className='w-[80px] flex-shrink-0 text-right text-[13px] text-[var(--text-secondary)]'>
                {model.inferenceCount.toLocaleString()}
              </span>
              <span className='flex-1 text-right text-[13px] font-medium text-[var(--text-primary)]'>
                {formatCost(model.estimatedCost)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export function CostDashboard() {
  const [selectedRange, setSelectedRange] = useState(2) // default 24h
  const hours = TIME_RANGES[selectedRange].hours

  const { data: stats, isLoading, error } = useCostStats(hours, { refetchInterval: 30000 })

  const tokenTimeSeries = useMemo(
    () => (stats?.segments ?? []).map((s) => ({ timestamp: s.timestamp, value: s.totalTokens })),
    [stats]
  )

  const costTimeSeries = useMemo(
    () => (stats?.segments ?? []).map((s) => ({ timestamp: s.timestamp, value: s.estimatedCost })),
    [stats]
  )

  const inferenceTimeSeries = useMemo(
    () => (stats?.segments ?? []).map((s) => ({ timestamp: s.timestamp, value: s.inferenceCount })),
    [stats]
  )

  return (
    <div className='flex h-full flex-1 flex-col overflow-auto bg-white pt-[28px] pl-[24px] pr-[24px] dark:bg-[var(--bg)]'>
      {/* Header */}
      <div className='mb-[16px] flex items-center justify-between'>
        <div className='flex items-center gap-[8px]'>
          <DollarSign className='h-[18px] w-[18px] text-[var(--text-primary)]' />
          <h1 className='font-semibold text-[var(--text-primary)] text-lg'>LLM Cost Dashboard</h1>
        </div>
        <div className='flex items-center gap-[4px] rounded-[6px] bg-[var(--surface-2)] p-[2px]'>
          {TIME_RANGES.map((range, idx) => (
            <button
              key={range.label}
              onClick={() => setSelectedRange(idx)}
              className={cn(
                'rounded-[4px] px-[10px] py-[4px] text-[12px] font-medium transition-colors',
                idx === selectedRange
                  ? 'bg-[var(--surface-4)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className='flex flex-1 items-center justify-center'>
          <div className='text-center text-[var(--text-error)]'>
            <p className='font-medium text-[13px]'>Error loading cost data</p>
            <p className='mt-[4px] text-[12px]'>{error.message}</p>
          </div>
        </div>
      ) : (
        <div className='flex min-h-0 flex-1 flex-col gap-[16px] pb-[24px]'>
          {/* Engine summary pills */}
          {stats && stats.engines.length > 0 && (
            <div className='flex gap-[8px]'>
              {stats.engines.map((eng) => (
                <div
                  key={eng.engine}
                  className='flex items-center gap-[6px] rounded-[6px] bg-[var(--surface-2)] px-[12px] py-[6px]'
                >
                  <Zap className='h-[12px] w-[12px] text-[var(--text-secondary)]' />
                  <span className='text-[12px] font-medium capitalize text-[var(--text-primary)]'>
                    {eng.engine}
                  </span>
                  <span className='text-[12px] text-[var(--text-secondary)]'>
                    {formatTokens(eng.totalTokens)} tokens · {formatCost(eng.estimatedCost)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Summary cards */}
          <div className='grid grid-cols-1 gap-[16px] md:grid-cols-3'>
            <SummaryCard
              title='Total Tokens'
              value={stats ? formatTokens(stats.totalTokens) : '—'}
              chartData={tokenTimeSeries}
              color='var(--brand-tertiary)'
              isLoading={isLoading}
            />
            <SummaryCard
              title='Estimated Cost'
              value={stats ? formatCost(stats.totalEstimatedCost) : '—'}
              chartData={costTimeSeries}
              color='var(--c-22C55E)'
              isLoading={isLoading}
            />
            <SummaryCard
              title='Inferences'
              value={stats ? stats.totalInferences.toLocaleString() : '—'}
              chartData={inferenceTimeSeries}
              color='var(--c-F59E0B)'
              isLoading={isLoading}
            />
          </div>

          {/* Model breakdown table */}
          <div className='min-h-0 flex-1 overflow-hidden'>
            {isLoading ? (
              <div className='flex h-[200px] items-center justify-center'>
                <Loader2 className='h-[16px] w-[16px] animate-spin text-[var(--text-secondary)]' />
              </div>
            ) : stats ? (
              <ModelTable stats={stats} />
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

