import { useTranslation } from 'react-i18next'
import { Coins } from 'lucide-react'
import type { AgentUsage } from '../../utils/agentStream'
import { formatTokens } from '../../utils/agentStream'

export interface AgentUsageBadgeProps {
  usage: AgentUsage | null
  /** 紧凑模式：只显示总 token（对话页输入框旁） */
  compact?: boolean
  className?: string
}

/**
 * 统一的 Agent 用量徽标。对话页、编码会话顶栏、任务看板详情共用，
 * 历史上只有编码会话显示用量，这里补齐并收敛为一份实现。
 */
export default function AgentUsageBadge({ usage, compact = false, className = '' }: AgentUsageBadgeProps) {
  const { t } = useTranslation('agent')
  if (!usage || usage.totalTokens <= 0) return null

  const segments = [t('usage.tokens', { input: formatTokens(usage.promptTokens), output: formatTokens(usage.completionTokens) })]
  if (usage.cachedTokens > 0) segments.push(t('usage.cached', { value: formatTokens(usage.cachedTokens) }))
  if (usage.latencyMs > 0) segments.push(t('usage.latency', { seconds: (usage.latencyMs / 1000).toFixed(1) }))
  const title = segments.join(' · ')

  if (compact) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] tabular-nums text-gray-500 dark:text-gray-400 ${className}`}
        title={title}
      >
        <Coins size={10} />
        {formatTokens(usage.totalTokens)}
      </span>
    )
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] tabular-nums text-gray-600 dark:text-gray-300 ${className}`}
      title={title}
    >
      <Coins size={12} className="shrink-0 text-gray-400 dark:text-gray-500" />
      <span className="font-medium">{formatTokens(usage.totalTokens)}</span>
      {usage.cachedTokens > 0 && (
        <span className="border-l border-gray-200 pl-1.5 text-[10px] text-gray-400 dark:border-white/10 dark:text-gray-500">
          {t('usage.cachedShort', { value: formatTokens(usage.cachedTokens) })}
        </span>
      )}
    </span>
  )
}
